/**
 * Signed, stateless session cookies (HMAC-SHA256). Holds the Google OAuth
 * session (tokens + profile) and the short-lived pending-events reference.
 * No database: the cookie itself is the session store, and tokens are only
 * kept for the session lifetime (signed, httpOnly, 7-day max).
 *
 * IMPORTANT: never store secrets in the browser beyond this signed cookie —
 * the refresh token is kept server-side only via the httpOnly cookie.
 */
import crypto from "node:crypto";
import type { GoogleAccount } from "@/types";

const SESSION_COOKIE = "s2c_session";
const OAUTH_COOKIE = "s2c_oauth";
const PENDING_COOKIE = "s2c_pending";
const MAX_AGE_S = 7 * 24 * 60 * 60; // 7 days

export interface SessionData {
  account: GoogleAccount;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
}

interface PendingRef {
  ok: boolean;
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("AUTH_SECRET is missing or too short (min 16 chars).");
  }
  return secret;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64url");
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", getAuthSecret()).update(payload).digest("base64url");
}

export function seal(data: unknown): string {
  const payload = b64url(Buffer.from(JSON.stringify(data), "utf8"));
  return `${payload}.${sign(payload)}`;
}

export function unseal<T>(token: string | undefined | null): T | null {
  if (!token) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = sign(payload);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

// ─── Cookie helpers (work with NextRequest/Request in route handlers) ────────

export function cookieHeader(name: string, value: string, maxAge = MAX_AGE_S, path = "/"): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export function clearCookieHeader(name: string, path = "/"): string {
  return `${name}=; Path=${path}; Max-Age=0; HttpOnly; SameSite=Lax`;
}

export function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.get("cookie") ?? "";
  const out: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

export function setSessionCookie(res: Response, data: SessionData): void {
  res.headers.append("Set-Cookie", cookieHeader(SESSION_COOKIE, seal(data)));
}

export function readSession(req: Request): SessionData | null {
  const cookies = parseCookies(req);
  return unseal<SessionData>(cookies[SESSION_COOKIE]);
}

export function clearSession(res: Response): void {
  res.headers.append("Set-Cookie", clearCookieHeader(SESSION_COOKIE));
}

export function setOAuthStateCookie(res: Response, value: string): void {
  // 10 minutes, auth flow only
  res.headers.append("Set-Cookie", cookieHeader(OAUTH_COOKIE, value, 600, "/api/auth"));
}

export function readOAuthState(req: Request): string | null {
  return parseCookies(req)[OAUTH_COOKIE] ?? null;
}

export function clearOAuthState(res: Response): void {
  res.headers.append("Set-Cookie", clearCookieHeader(OAUTH_COOKIE, "/api/auth"));
}

/** Mark "reviewed events preserved" so the review page can restore after OAuth. */
export function setPendingFlag(res: Response): void {
  res.headers.append("Set-Cookie", cookieHeader(PENDING_COOKIE, seal({ ok: true } as PendingRef), 1800));
}

export function readPendingFlag(req: Request): boolean {
  const cookies = parseCookies(req);
  return unseal<PendingRef>(cookies[PENDING_COOKIE])?.ok === true;
}

// ─── OAuth helpers ───────────────────────────────────────────────────────────

export function generateState(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function generatePkce(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}
