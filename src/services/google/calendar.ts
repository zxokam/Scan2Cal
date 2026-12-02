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
    const body = (await res.json()) as { error?: { message?: string } };
    return body?.error?.message ?? "";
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
  const from = addDayN(fromIso, -1);
  const to = addDayN(toIso, 1);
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

function googleTime(date: string, time: string, timezone: string) {
  return { dateTime: `${date}T${time}:00`, timeZone: timezone };
}

export function toGoogleEventPayload(e: CalendarEvent, timezone: string) {
  const descriptionParts = [
    e.description,
    e.subject ? `Subject: ${e.subject}${e.subjectCode ? ` (${e.subjectCode})` : ""}` : "",
    e.organizer ? `Organiser: ${e.organizer}` : "",
    "Added by Scan2Cal",
  ].filter(Boolean);

  const payload: Record<string, unknown> = {
    summary: e.title,
    location: e.location || undefined,
    description: descriptionParts.join("\n"),
    colorId: e.colorId,
    reminders: {
      useDefault: false,
      overrides: e.reminders.slice(0, 5).map((r) => ({
        method: r.method,
        minutes: r.minutes,
      })),
    },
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
    payload.end = { date: addDay(anchor) };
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
    const exdates = r.excludedDates.map((d) => `${d.replace(/-/g, "")}T000000Z`);
    payload.recurrence = [`RRULE:${parts.join(";")}`, `EXDATE;VALUE=DATE:${r.excludedDates.map((d) => d.replace(/-/g, "")).join(",")}`];
  } else {
    payload.recurrence = [`RRULE:${parts.join(";")}`];
  }
  }
  return payload;
}

function addDay(d: string): string {
  const dt = new Date(Date.parse(d));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

/** End = start + durationMinutes, rolling into the next day when needed. */
function endAfterDuration(date: string, time: string, durationMinutes: number): { date: string; time: string } {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + durationMinutes;
  const days = Math.floor(total / 1440);
  const rem = total % 1440;
  const endDate = days > 0 ? addDayN(date, days) : date;
  return { date: endDate, time: `${String(Math.floor(rem / 60)).padStart(2, "0")}:${String(rem % 60).padStart(2, "0")}` };
}

/** Same-day endTime, or rolls to next day when endTime is on/before start. */
function endOnOrAfter(date: string, startTime: string, endTime: string): { date: string; time: string } {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  if (toMin(endTime) > toMin(startTime)) return { date, time: endTime };
  // endTime on/before start = crosses midnight (e.g. 23:00 → 00:30)
  return { date: addDayN(date, 1), time: endTime };
}

function addDayN(d: string, n: number): string {
  const dt = new Date(Date.parse(d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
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
      const created = await gcal<{ id: string; htmlLink: string }>(
        accessToken,
        `/calendars/${encodeURIComponent(options.calendarId)}/events`,
        { method: "POST", body: JSON.stringify(payload) }
      );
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
