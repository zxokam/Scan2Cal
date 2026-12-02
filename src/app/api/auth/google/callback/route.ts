import { NextResponse } from "next/server";
import { getAppUrl } from "@/config";
import { exchangeCodeForTokens, fetchUserInfo, GoogleApiError } from "@/services/google";
import {
  readOAuthState,
  clearOAuthState,
  setSessionCookie,
  setPendingFlag,
} from "@/utils/session";

export const runtime = "nodejs";

/**
 * GET /api/auth/google/callback?code=...&state=...
 * Validates state, exchanges the code (PKCE), signs the user in, and
 * redirects back to where they started — preserving reviewed events
 * (they live in sessionStorage on the client, untouched by this flow).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  // Prefer APP_URL; fall back to the public Host header — never the internal
  // bind address (Railway runs the app on 0.0.0.0:8080, which browsers can't open).
  const configuredAppUrl = getAppUrl();
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const hostIsInternal = host.includes("0.0.0.0") || host.includes("localhost:8080");
  const proto = host.includes("localhost") || host.includes("0.0.0.0") ? "http" : "https";
  const base = configuredAppUrl || (hostIsInternal ? url.origin.replace(/0\.0\.0\.0/, "localhost") : `${proto}://${host}`);

  const errorParam = url.searchParams.get("error");
  if (errorParam) {
    return NextResponse.redirect(`${base}/settings?authError=${encodeURIComponent("Google sign-in was cancelled or failed.")}`);
  }

  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state") ?? "";
  if (!code || !stateParam) {
    return NextResponse.redirect(`${base}/settings?authError=${encodeURIComponent("Invalid Google sign-in response.")}`);
  }

  const cookieRaw = readOAuthState(req);
  let stored: { state?: string; verifier?: string; returnTo?: string } = {};
  try {
    stored = cookieRaw ? (JSON.parse(cookieRaw) as typeof stored) : {};
  } catch {
    stored = {};
  }

  const [receivedState, returnToRaw] = stateParam.split("|");
  const returnTo = returnToRaw && returnToRaw.startsWith("/") && !returnToRaw.startsWith("//") ? returnToRaw : "/";

  if (!stored.state || !stored.verifier || stored.state !== receivedState) {
    return NextResponse.redirect(
      `${base}/settings?authError=${encodeURIComponent("Sign-in verification failed (invalid state). Please try connecting again.")}`
    );
  }

  try {
    const tokens = await exchangeCodeForTokens(code, stored.verifier);
    const account = await fetchUserInfo(tokens.accessToken);

    const res = NextResponse.redirect(`${base}${returnTo}?connected=1`);
    setSessionCookie(res, {
      account,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
    });
    setPendingFlag(res);
    clearOAuthState(res);
    return res;
  } catch (err) {
    const message =
      err instanceof GoogleApiError || err instanceof Error
        ? err.message
        : "Google sign-in failed.";
    const res = NextResponse.redirect(`${base}${returnTo}?authError=${encodeURIComponent(message)}`);
    clearOAuthState(res);
    return res;
  }
}
