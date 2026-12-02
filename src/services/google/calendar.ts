/**
 * Google OAuth 2.0 (PKCE) + Calendar API client.
 * Scopes are the minimum needed: read calendar list, manage events.
 */
import type {
  CalendarListEntry,
  CalendarEvent,
  SyncResultItem,
  GoogleAccount,
} from "@/types";
import { getGoogleConfig } from "@/config";
import { localDuplicateKey, googleDuplicateKey, effectiveDate, effectiveUntil } from "@/utils/conflicts";
import { addDays, endAfterDuration, endOnOrAfter, eventDescription } from "@/utils/datetime";

const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "openid",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
].join(" ");

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v3/userinfo";

export { SCOPES };

export class GoogleApiError extends Error {
  status: number;
  retryable: boolean;
  constructor(message: string, status: number, retryable: boolean) {
    super(message);
    this.name = "GoogleApiError";
    this.status = status;
    this.retryable = retryable;
  }
}

// ─── OAuth ──────────────────────────────────────────────────────────────────

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

export function buildAuthUrl(state: string, codeChallenge: string): string {
  const { clientId, redirectUri } = getGoogleConfig();
  if (!clientId || !redirectUri) {
    throw new GoogleApiError(
      "Google sign-in is not configured. The administrator must set GOOGLE_CLIENT_ID and GOOGLE_REDIRECT_URI.",
      503,
      false
    );
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string, codeVerifier: string): Promise<OAuthTokens> {
  const { clientId, clientSecret, redirectUri } = getGoogleConfig();
  let res: Response;
  try {
    res = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: codeVerifier,
      }),
    });
  } catch {
    throw new GoogleApiError("Could not reach Google's sign-in service. Check your connection.", 502, true);
  }
  if (!res.ok) {
    const detail = await safeErrorMessage(res);
    throw new GoogleApiError(
      `Google sign-in failed: ${detail || `token exchange error (${res.status})`}.`,
      res.status === 400 ? 400 : 502,
      res.status >= 500
    );
  }
  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<OAuthTokens> {
  const { clientId, clientSecret } = getGoogleConfig();
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    throw new GoogleApiError("Your Google session has expired. Please reconnect your account.", 401, false);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  return {
    accessToken: data.access_token,
    refreshToken,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

export async function fetchUserInfo(accessToken: string): Promise<GoogleAccount> {
  const res = await fetch(USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new GoogleApiError("Could not load your Google profile.", 502, true);
  }
  const data = (await res.json()) as { email?: string; name?: string; picture?: string };
  if (!data.email) {
    throw new GoogleApiError("Google did not return an email address for this account.", 400, false);
  }
  return { email: data.email, name: data.name, picture: data.picture };
}

// ─── Calendar API ────────────────────────────────────────────────────────────

async function safeErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      error?: { message?: string; errors?: { message?: string; reason?: string; location?: string }[] };
    };
    const message = body?.error?.message ?? "";
    // Google's error.errors array names the exact offending field/reason —
    // far more useful than the bare "Bad Request" top-level message.
    const details = (body?.error?.errors ?? [])
      .map((e) => [e.reason, e.location, e.message].filter(Boolean).join(": "))
      .filter((s, i, arr) => s && arr.indexOf(s) === i)
      .join("; ");
    if (details && details !== message) return `${message} (${details})`.trim();
    return message;
  } catch {
    return "";
  }
}

async function gcal<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const detail = await safeErrorMessage(res);
    if (res.status === 401) {
      throw new GoogleApiError("Your Google session has expired. Please reconnect.", 401, false);
    }
    if (res.status === 403 && /quota|limit/i.test(detail)) {
      throw new GoogleApiError("Google Calendar quota reached. Please retry in a few seconds.", 429, true);
    }
    throw new GoogleApiError(detail || `Google Calendar error (${res.status}).`, res.status, res.status >= 500);
  }
  return (await res.json()) as T;
}

export async function listCalendars(accessToken: string): Promise<CalendarListEntry[]> {
  const data = await gcal<{ items: CalendarListEntry[] }>(
    accessToken,
    "/users/me/calendarList?minAccessRole=writer&fields=items(id,summary,primary,colorId,accessRole)"
  );
  return data.items ?? [];
}

export interface GoogleEventLite {
  id: string;
  summary?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  status?: string;
}

export async function listUpcomingEvents(
  accessToken: string,
  calendarId: string,
  fromIso: string,
  toIso: string
): Promise<GoogleEventLite[]> {
  // fromIso/toIso are user-local wall dates; widen by a day each side so
  // UTC-offset events on the boundary days fall inside the window.
  const from = addDays(fromIso, -1);
  const to = addDays(toIso, 1);
  const params = new URLSearchParams({
    timeMin: `${from}T00:00:00Z`,
    timeMax: `${to}T23:59:59Z`,
    maxResults: "500",
    orderBy: "startTime",
    singleEvents: "true",
    fields: "items(id,summary,start(dateTime,date),status)",
  });
  const data = await gcal<{ items: GoogleEventLite[] }>(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events?${params}`
  );
  return (data.items ?? []).filter((e) => e.status !== "cancelled");
}

// ─── Event formatting (domain → Google payload) ─────────────────────────────

const WEEKDAY_MAP = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

// Scan2Cal stores colors by name (EVENT_COLORS keys); Google's API only
// accepts its own numeric palette ids "1"–"11". The hex palette in
// types/index.ts is Google's, so this mapping is 1:1 in appearance.
const GOOGLE_COLOR_IDS: Record<string, string> = {
  tomato: "11",
  flamingo: "4",
  tangerine: "6",
  banana: "5",
  sage: "2",
  basil: "10",
  peacock: "9",
  blueberry: "1",
  lavender: "7",
  grape: "8",
  graphite: "8",
};

function googleColorId(colorId: string | undefined): string | undefined {
  return colorId ? GOOGLE_COLOR_IDS[colorId] : undefined;
}

function googleTime(date: string, time: string, timezone: string) {
  return { dateTime: `${date}T${time}:00`, timeZone: timezone };
}

export function toGoogleEventPayload(e: CalendarEvent, timezone: string) {
  const payload: Record<string, unknown> = {
    summary: e.title,
    location: e.location || undefined,
    description: [...eventDescription(e), "Added by Scan2Cal"].join("\n"),
    colorId: googleColorId(e.colorId),
    // useDefault:false with explicit overrides is the shape Google 400s on
    // for API-created events — let the calendar defaults apply instead.
    ...(e.reminders.length > 0
      ? {
          reminders: {
            useDefault: false,
            overrides: e.reminders.slice(0, 5).map((r) => ({
              method: r.method,
              minutes: r.minutes,
            })),
          },
        }
      : {}),
  };

  const anchor = effectiveDate(e);
  if (e.deadline && !anchor) {
    const [d, t] = e.deadline.split("T");
    const start = t || "23:59";
    payload.start = googleTime(d, start, timezone);
    const end = endAfterDuration(d, start, 60);
    payload.end = googleTime(end.date, end.time, timezone);
  } else if (anchor && !e.startTime) {
    // All-day event: end is exclusive (+1 day)
    payload.start = { date: anchor };
    payload.end = { date: addDays(anchor, 1) };
  } else if (anchor) {
    const start = e.startTime!;
    // end defaults to start + 1h; durations may cross midnight
    const end = e.endTime ? endOnOrAfter(anchor, start, e.endTime) : endAfterDuration(anchor, start, 60);
    payload.start = googleTime(anchor, start, timezone);
    payload.end = googleTime(end.date, end.time, timezone);
  }

  const r = e.recurrence;
  const until = effectiveUntil(e);
  if (r && anchor && until) {
    const parts: string[] = [`FREQ=${r.freq.toUpperCase()}`, `UNTIL=${until.replace(/-/g, "")}T235959Z`];
    if (r.freq === "weekly" && r.byDay?.length) {
      parts.push(`BYDAY=${r.byDay.map((d) => WEEKDAY_MAP[d]).join(",")}`);
    }
    if (r.excludedDates.length) {
      payload.recurrence = [
        `RRULE:${parts.join(";")}`,
        `EXDATE;VALUE=DATE:${r.excludedDates.map((d) => d.replace(/-/g, "")).join(",")}`,
      ];
    } else {
      payload.recurrence = [`RRULE:${parts.join(";")}`];
    }
  }
  return payload;
}

// ─── Sync ────────────────────────────────────────────────────────────────────

export interface SyncOptions {
  calendarId: string;
  timezone: string;
  checkDuplicates: boolean;
  checkConflicts: boolean;
}

export async function syncEvents(
  accessToken: string,
  events: CalendarEvent[],
  options: SyncOptions
): Promise<SyncResultItem[]> {
  const results: SyncResultItem[] = [];

  // Existing events across the whole span for duplicate detection
  let existingKeys = new Set<string>();
  if (options.checkDuplicates && events.length) {
    const dates = events.map((e) => e.date ?? e.deadline?.split("T")[0] ?? "").filter(Boolean).sort();
    if (dates.length) {
      try {
        const existing = await listUpcomingEvents(
          accessToken,
          options.calendarId,
          dates[0],
          dates[dates.length - 1]
        );
        existingKeys = new Set(existing.map(googleDuplicateKey));
      } catch (err) {
        if (err instanceof GoogleApiError && !err.retryable) throw err;
        // Duplicate check best-effort; proceed if it fails
      }
    }
  }

  for (const e of events) {
    try {
      if (options.checkDuplicates) {
        const key = localDuplicateKey(e);
        if (existingKeys.has(key)) {
          results.push({
            eventId: e.id,
            title: e.title,
            status: "duplicate",
            message: "A similar event already exists in this calendar.",
          });
          continue;
        }
      }

      const payload = toGoogleEventPayload(e, options.timezone);
      let created: { id: string; htmlLink: string };
      try {
        created = await gcal<{ id: string; htmlLink: string }>(
          accessToken,
          `/calendars/${encodeURIComponent(options.calendarId)}/events`,
          { method: "POST", body: JSON.stringify(payload) }
        );
      } catch (err) {
        // A 400 means Google rejected a field. Old clients send color names;
        // reminders overrides can also be rejected per-calendar — retry once
        // with all optional presentation fields stripped rather than fail.
        if (err instanceof GoogleApiError && err.status === 400) {
          const minimal = { ...payload } as Partial<typeof payload>;
          delete minimal.colorId;
          delete minimal.reminders;
          created = await gcal<{ id: string; htmlLink: string }>(
            accessToken,
            `/calendars/${encodeURIComponent(options.calendarId)}/events`,
            { method: "POST", body: JSON.stringify(minimal) }
          );
        } else {
          throw err;
        }
      }
      results.push({
        eventId: e.id,
        title: e.title,
        status: "success",
        calendarLink: created.htmlLink,
      });
    } catch (err) {
      if (err instanceof GoogleApiError) {
        if (err.status === 401) throw err; // whole session expired
        results.push({ eventId: e.id, title: e.title, status: "error", message: err.message });
      } else {
        results.push({
          eventId: e.id,
          title: e.title,
          status: "error",
          message: "Unexpected error while adding this event.",
        });
      }
    }
  }
  return results;
}
