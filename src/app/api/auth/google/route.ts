import { NextResponse } from "next/server";
import { RATE_LIMIT, getAppUrl } from "@/config";
import { buildAuthUrl } from "@/services/google";
import { generateState, generatePkce, setOAuthStateCookie } from "@/utils/session";
import { rateLimit, clientKey } from "@/utils/rateLimit";

export const runtime = "nodejs";

/**
 * GET /api/auth/google?returnTo=/review
 * Starts the OAuth flow. Stores state + PKCE verifier in a short-lived
 * httpOnly cookie scoped to /api/auth, so the callback can validate it.
 */
export async function GET(req: Request) {
  const rl = rateLimit(`auth:${clientKey(req)}`, RATE_LIMIT.auth.limit, RATE_LIMIT.auth.windowMs);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many sign-in attempts. Try again shortly." }, { status: 429 });
  }

  const url = new URL(req.url);
  const returnToRaw = url.searchParams.get("returnTo") ?? "/";
  // Only allow internal paths (open-redirect protection)
  const returnTo = returnToRaw.startsWith("/") && !returnToRaw.startsWith("//") ? returnToRaw : "/";

  try {
    const state = generateState();
    const { verifier, challenge } = generatePkce();

    const authUrl = buildAuthUrl(`${state}|${returnTo}`, challenge);

    const res = NextResponse.redirect(authUrl);
    // Store verifier + returnTo, sealed with the auth secret
    setOAuthStateCookie(res, JSON.stringify({ state, verifier, returnTo }));
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not start Google sign-in.";
    return NextResponse.redirect(
      `${url.origin}${returnTo.startsWith("/") ? returnTo : "/"}?authError=${encodeURIComponent(message)}`
    );
  }
}
