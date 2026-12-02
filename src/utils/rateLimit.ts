/**
 * Simple fixed-window in-memory rate limiter. Per-instance (single Railway
 * service) — sufficient for the no-database initial version.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    // Bound memory: evict expired entries once the map is at capacity
    if (buckets.size >= MAX_BUCKETS) {
      for (const [k, v] of buckets) {
        if (v.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size >= MAX_BUCKETS) buckets.clear();
    }
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterMs: 0 };
  }
  if (b.count >= limit) {
    return { allowed: false, remaining: 0, retryAfterMs: b.resetAt - now };
  }
  b.count += 1;
  return { allowed: true, remaining: limit - b.count, retryAfterMs: 0 };
}

/** Periodic sweep to keep memory bounded. */
if (typeof setInterval === "function") {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }, 60_000);
  if (typeof timer === "object" && "unref" in timer) timer.unref();
}

// Hard cap so spoofed-key floods can't grow memory unboundedly.
const MAX_BUCKETS = 10_000;

/**
 * Client IP for rate-limit keys. x-forwarded-for's FIRST hop is client-
 * controlled; on Railway (single trusted proxy) the LAST hop is the proxy's
 * observed remote address, so prefer it and fall back to the first hop only
 * when there is exactly one (no proxy chain to lie about).
 */
export function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const hops = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (hops.length > 1) return hops[hops.length - 1];
    return hops[0];
  }
  return req.headers.get("x-real-ip") ?? "unknown";
}
