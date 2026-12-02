import { NextResponse } from "next/server";
import { listCalendars, refreshAccessToken, GoogleApiError } from "@/services/google";
import { readSession, setSessionCookie } from "@/utils/session";

export const runtime = "nodejs";

/** GET /api/calendar/list → user's writable calendars */
export async function GET(req: Request) {
  let session = readSession(req);
  if (!session) {
    return NextResponse.json({ error: "Not connected to Google Calendar." }, { status: 401 });
  }

  let accessToken = session.accessToken;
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
    } catch (err) {
      const res = NextResponse.json(
        { error: err instanceof GoogleApiError ? err.message : "Session refresh failed. Please reconnect." },
        { status: 401 }
      );
      return res;
    }
  }

  try {
    const calendars = await listCalendars(accessToken);
    const res = NextResponse.json({ calendars });
    if (session.accessToken !== accessToken) {
      setSessionCookie(res, session);
    }
    return res;
  } catch (err) {
    if (err instanceof GoogleApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status >= 500 ? 502 : err.status });
    }
    return NextResponse.json({ error: "Could not load your calendars." }, { status: 502 });
  }
}
