import { NextResponse } from "next/server";
import { readSession, clearSession } from "@/utils/session";

export const runtime = "nodejs";

/** GET /api/auth/session → current account (no tokens) */
export async function GET(req: Request) {
  const session = readSession(req);
  if (!session) {
    return NextResponse.json({ connected: false });
  }
  const expired = session.expiresAt <= Date.now() - 30_000;
  return NextResponse.json({
    connected: !expired,
    account: session.account,
    expiresAt: session.expiresAt,
  });
}

/** DELETE /api/auth/session → disconnect */
export async function DELETE(req: Request) {
  const res = NextResponse.json({ connected: false });
  clearSession(res);
  return res;
}
