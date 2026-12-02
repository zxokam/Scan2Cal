import { NextResponse } from "next/server";
import { RATE_LIMIT, MAX_IMAGES_PER_SCAN } from "@/config";
import { syncEvents, refreshAccessToken, GoogleApiError } from "@/services/google";
import { readSession, setSessionCookie } from "@/utils/session";
import { rateLimit, clientKey } from "@/utils/rateLimit";
import { detectConflicts, detectDuplicates, missingInfo, isSyncable } from "@/utils/conflicts";
import type { CalendarEvent } from "@/types";
import { normalizeEvent } from "@/utils/aiValidation";

export const runtime = "nodejs";
export const maxDuration = 120;

interface SyncBody {
  events?: unknown[];
  calendarId?: string;
  timezone?: string;
  checkDuplicates?: boolean;
  checkConflicts?: boolean;
}

/**
 * POST /api/calendar/sync
 * Body: { events: CalendarEvent[], calendarId, timezone, checkDuplicates, checkConflicts }
 * Client sends its reviewed events (sessionStorage survives the OAuth redirect).
 */
export async function POST(req: Request) {
  const rl = rateLimit(`sync:${clientKey(req)}`, RATE_LIMIT.sync.limit, RATE_LIMIT.sync.windowMs);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sync requests. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } }
    );
  }

  let session = readSession(req);
  if (!session) {
    return NextResponse.json(
      { error: "Please connect your Google account before syncing." },
      { status: 401 }
    );
  }

  let body: SyncBody;
  try {
    body = (await req.json()) as SyncBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const calendarId = typeof body.calendarId === "string" && /^[a-zA-Z0-9@._-]+$/.test(body.calendarId)
    ? body.calendarId
    : "";
  if (!calendarId) {
    return NextResponse.json({ error: "No destination calendar selected." }, { status: 400 });
  }
  const timezone =
    typeof body.timezone === "string" && /^[A-Za-z_\/+-]+$/.test(body.timezone)
      ? body.timezone
      : "Asia/Kuala_Lumpur";

  if (!Array.isArray(body.events) || body.events.length === 0) {
    return NextResponse.json({ error: "No events selected to sync." }, { status: 400 });
  }
  if (body.events.length > 200) {
    return NextResponse.json({ error: "Too many events (max 200 per sync)." }, { status: 400 });
  }

  // Re-validate every event server-side (AI/ client data is untrusted)
  const events: CalendarEvent[] = body.events
    .map((e, i) => normalizeEvent(e, i))
    .filter((e): e is CalendarEvent => e !== null);
  if (events.length === 0) {
    return NextResponse.json({ error: "The events data was invalid." }, { status: 400 });
  }

  const syncable = events.filter(isSyncable);
  const unsyncable = events.filter((e) => !isSyncable(e));
  if (syncable.length === 0) {
    return NextResponse.json(
      {
        error: "None of the selected events have a date, deadline or weekly day. Please fill in missing details first.",
        results: [],
      },
      { status: 422 }
    );
  }

  // Refresh token if near expiry
  let accessToken = session.accessToken;
  let updatedSession = false;
  if (session.expiresAt <= Date.now() + 60_000) {
    if (!session.refreshToken) {
      return NextResponse.json(
        { error: "Your Google session has expired. Please reconnect your account." },
        { status: 401 }
      );
    }
    try {
      const refreshed = await refreshAccessToken(session.refreshToken);
      session = { ...session, ...refreshed };
      accessToken = refreshed.accessToken;
      updatedSession = true;
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof GoogleApiError ? err.message : "Session refresh failed. Please reconnect." },
        { status: 401 }
      );
    }
  }

  try {
    const results = await syncEvents(accessToken, syncable, {
      calendarId,
      timezone,
      checkDuplicates: body.checkDuplicates !== false,
      checkConflicts: body.checkConflicts !== false,
    });

    for (const e of unsyncable) {
      results.push({
        eventId: e.id,
        title: e.title,
        status: "error",
        message: `Missing ${missingInfo(e).join(", ")} — not synced.`,
      });
    }

    // Conflict warnings (within the batch, informational only)
    const conflictWarnings: string[] = [];
    if (body.checkConflicts !== false) {
      const conflicts = detectConflicts(syncable);
      if (conflicts.length) {
        conflictWarnings.push(
          `${conflicts.length} overlapping time slot${conflicts.length > 1 ? "s" : ""} detected in your selection.`
        );
      }
    }
    const dupWarnings: string[] = [];
    const dups = detectDuplicates(syncable);
    if (dups.size) {
      dupWarnings.push(`${dups.size} possible duplicate event${dups.size > 1 ? "s" : ""} in this batch.`);
    }

    const res = NextResponse.json({ results, conflictWarnings, dupWarnings });
    if (updatedSession) setSessionCookie(res, session);
    return res;
  } catch (err) {
    if (err instanceof GoogleApiError && err.status === 401) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof GoogleApiError ? err.message : "Synchronization failed. Please retry." },
      { status: 502 }
    );
  }
}
