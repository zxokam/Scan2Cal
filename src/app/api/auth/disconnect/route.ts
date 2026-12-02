import { NextResponse } from "next/server";
import { readSession, clearSession } from "@/utils/session";

export const runtime = "nodejs";

/** DELETE /api/calendar/disconnect — clears the session cookie. */
export async function DELETE(req: Request) {
  const res = NextResponse.json({ connected: false });
  clearSession(res);
  return res;
}
