/**
 * Google Calendar API v3 client for the Scan2Cal Executa.
 * Uses short-lived OAuth tokens provided by Anna Platform Authorization —
 * zero custom OAuth flows or token storage.
 */
import {
  addDays,
  effectiveDate,
  effectiveUntil,
  endAfterDuration,
  endOnOrAfter,
  eventDescription,
  googleDuplicateKey,
  localDuplicateKey,
} from "./domain.mjs";

const WEEKDAY_MAP = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const GOOGLE_COLOR_IDS = {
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

export class GoogleApiError extends Error {
  constructor(message, status, retryable) {
    super(message);
    this.name = "GoogleApiError";
    this.status = status;
    this.retryable = retryable;
  }
}

async function safeErrorMessage(res) {
  try {
    const body = await res.json();
    const message = body?.error?.message ?? "";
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

async function gcal(accessToken, path, init = {}, fetchImpl = fetch) {
  const apiBase = (process.env.SCAN2CAL_GCAL_API_BASE || "https://www.googleapis.com/calendar/v3").replace(/\/+$/, "");
  const res = await fetchImpl(`${apiBase}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const detail = await safeErrorMessage(res);
    if (res.status === 401) {
      throw new GoogleApiError(
        "Google authorization expired or was revoked. Reconnect Google in Anna Settings → Authorizations.",
        401,
        false
      );
    }
    if (res.status === 403 && /insufficient|scope|permission/i.test(detail)) {
      throw new GoogleApiError(
        "Google Calendar permission is missing on this Anna Google authorization. Open Settings → Authorizations → Google and enable Calendar scopes.",
        403,
        false
      );
    }
    if (res.status === 403 && /quota|limit/i.test(detail)) {
      throw new GoogleApiError("Google Calendar quota reached. Please retry in a few seconds.", 429, true);
    }
    throw new GoogleApiError(detail || `Google Calendar error (${res.status}).`, res.status, res.status >= 500);
  }
  return res.json();
}

export async function fetchGoogleUserInfo(accessToken, fetchImpl = fetch) {
  const userInfoUrl = process.env.SCAN2CAL_GOOGLE_USERINFO_URL || "https://www.googleapis.com/oauth2/v3/userinfo";
  const res = await fetchImpl(userInfoUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new GoogleApiError("Could not load Google account profile.", res.status, res.status >= 500);
  }
  const data = await res.json();
  return {
    account_id: data.sub || data.email || "default",
    email: data.email || "",
    label: data.name || data.email || "Google",
    is_default: true,
    status: "active",
    scopes: [],
  };
}

export async function listCalendars(accessToken, fetchImpl = fetch) {
  const data = await gcal(
    accessToken,
    "/users/me/calendarList?minAccessRole=writer&fields=items(id,summary,primary,colorId,accessRole)",
    {},
    fetchImpl
  );
  return data.items ?? [];
}

export async function listUpcomingEvents(accessToken, calendarId, fromIso, toIso, fetchImpl = fetch) {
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
  const data = await gcal(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
    {},
    fetchImpl
  );
  return (data.items ?? []).filter((e) => e.status !== "cancelled");
}

function googleTime(date, time, timezone) {
  return { dateTime: `${date}T${time}:00`, timeZone: timezone };
}

export function toGoogleEventPayload(e, timezone, todayIso = new Date().toISOString().slice(0, 10)) {
  const payload = {
    summary: e.title,
    location: e.location || undefined,
    description: [...eventDescription(e), "Added by Scan2Cal for Anna"].join("\n"),
    colorId: e.colorId ? GOOGLE_COLOR_IDS[e.colorId] : undefined,
    ...(e.reminders?.length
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

  const anchor = effectiveDate(e, todayIso);
  if (e.deadline && !anchor) {
    const [d, t] = e.deadline.split("T");
    const start = t || "23:59";
    payload.start = googleTime(d, start, timezone);
    const end = endAfterDuration(d, start, 60);
    payload.end = googleTime(end.date, end.time, timezone);
  } else if (anchor && !e.startTime) {
    payload.start = { date: anchor };
    payload.end = { date: addDays(anchor, 1) };
  } else if (anchor) {
    const start = e.startTime;
    const end = e.endTime ? endOnOrAfter(anchor, start, e.endTime) : endAfterDuration(anchor, start, 60);
    payload.start = googleTime(anchor, start, timezone);
    payload.end = googleTime(end.date, end.time, timezone);
  }

  const r = e.recurrence;
  const until = effectiveUntil(e, todayIso);
  if (r && anchor && until) {
    const parts = [`FREQ=${r.freq.toUpperCase()}`, `UNTIL=${until.replace(/-/g, "")}T235959Z`];
    if (r.freq === "weekly" && r.byDay?.length) {
      parts.push(`BYDAY=${r.byDay.map((d) => WEEKDAY_MAP[d]).join(",")}`);
    }
    payload.recurrence = r.excludedDates?.length
      ? [
          `RRULE:${parts.join(";")}`,
          `EXDATE;VALUE=DATE:${r.excludedDates.map((d) => d.replace(/-/g, "")).join(",")}`,
        ]
      : [`RRULE:${parts.join(";")}`];
  }
  return payload;
}

export async function syncEvents(accessToken, events, options, fetchImpl = fetch) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const results = [];

  let existingKeys = new Set();
  if (options.checkDuplicates && events.length) {
    const dates = events
      .map((e) => effectiveDate(e, todayIso) ?? e.deadline?.split("T")[0] ?? "")
      .filter(Boolean)
      .sort();
    if (dates.length) {
      try {
        const existing = await listUpcomingEvents(
          accessToken,
          options.calendarId,
          dates[0],
          dates[dates.length - 1],
          fetchImpl
        );
        existingKeys = new Set(existing.map(googleDuplicateKey));
      } catch (err) {
        if (err instanceof GoogleApiError && !err.retryable) throw err;
      }
    }
  }

  for (const e of events) {
    try {
      if (options.checkDuplicates) {
        const key = localDuplicateKey(e, todayIso);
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

      const payload = toGoogleEventPayload(e, options.timezone, todayIso);
      let created;
      try {
        created = await gcal(
          accessToken,
          `/calendars/${encodeURIComponent(options.calendarId)}/events`,
          { method: "POST", body: JSON.stringify(payload) },
          fetchImpl
        );
      } catch (err) {
        if (err instanceof GoogleApiError && err.status === 400) {
          const minimal = { ...payload };
          delete minimal.colorId;
          delete minimal.reminders;
          created = await gcal(
            accessToken,
            `/calendars/${encodeURIComponent(options.calendarId)}/events`,
            { method: "POST", body: JSON.stringify(minimal) },
            fetchImpl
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
        if (err.status === 401 || err.status === 403) throw err;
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
