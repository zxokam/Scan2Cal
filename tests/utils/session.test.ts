import { describe, it, expect, vi, beforeEach } from "vitest";

// Session seal/unseal must work without AUTH_SECRET set in test env
process.env.AUTH_SECRET = "test-secret-0123456789abcdef";

const { seal, unseal, generateState, generatePkce, parseCookies, cookieHeader } = await import(
  "@/utils/session"
);

describe("session seal/unseal", () => {
  it("round-trips data", () => {
    const payload = { account: { email: "a@b.com" }, accessToken: "tok", expiresAt: 123 };
    const token = seal(payload);
    expect(unseal(token)).toEqual(payload);
  });

  it("rejects tampered payloads", () => {
    const token = seal({ ok: true });
    const tampered = token.slice(0, -4) + "AAAA";
    expect(unseal(tampered)).toBeNull();
  });

  it("rejects garbage tokens", () => {
    expect(unseal(null)).toBeNull();
    expect(unseal("")).toBeNull();
    expect(unseal("not.a.token")).toBeNull();
    expect(unseal("onlypayload")).toBeNull();
  });
});

describe("oauth helpers", () => {
  it("generates unique states", () => {
    expect(generateState()).not.toBe(generateState());
  });

  it("generates verifiable PKCE pairs", async () => {
    const { verifier, challenge } = generatePkce();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    // S256: challenge = base64url(sha256(verifier))
    const crypto = await import("node:crypto");
    const expected = crypto.createHash("sha256").update(verifier).digest("base64url");
    expect(challenge).toBe(expected);
  });
});

describe("cookie helpers", () => {
  it("builds httpOnly cookies", () => {
    const h = cookieHeader("s2c_session", "abc");
    expect(h).toContain("HttpOnly");
    expect(h).toContain("SameSite=Lax");
    expect(h).toContain("s2c_session=abc");
  });

  it("parses request cookies", () => {
    const req = new Request("https://x.test", {
      headers: { cookie: "a=1; b=two%20words; s2c_session=tok.abc" },
    });
    const cookies = parseCookies(req);
    expect(cookies.a).toBe("1");
    expect(cookies.b).toBe("two words");
    expect(cookies["s2c_session"]).toBe("tok.abc");
  });
});

import { rateLimit, clientKey } from "@/utils/rateLimit";

describe("rateLimit", () => {
  beforeEach(() => {
    // unique keys per test
  });

  it("allows requests under the limit", () => {
    const key = `t1-${Math.random()}`;
    for (let i = 0; i < 5; i++) {
      expect(rateLimit(key, 5, 1000).allowed).toBe(true);
    }
  });

  it("blocks requests over the limit with retry-after", () => {
    const key = `t2-${Math.random()}`;
    for (let i = 0; i < 3; i++) rateLimit(key, 3, 60_000);
    const res = rateLimit(key, 3, 60_000);
    expect(res.allowed).toBe(false);
    expect(res.retryAfterMs).toBeGreaterThan(0);
  });

  it("uses the last x-forwarded-for hop (trusted proxy observation) for client keys", () => {
    const req = new Request("https://x.test", {
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
    });
    expect(clientKey(req)).toBe("5.6.7.8");
  });

  it("uses the single x-forwarded-for hop when no proxy chain exists", () => {
    const req = new Request("https://x.test", {
      headers: { "x-forwarded-for": "1.2.3.4" },
    });
    expect(clientKey(req)).toBe("1.2.3.4");
  });
});
