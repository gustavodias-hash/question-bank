// Request limits of the Site gate, on the Cloudflare Rate Limiting binding
// (`ratelimits` in wrangler.jsonc). Counters are approximate and kept per
// Cloudflare location: they slow abuse down, they are not an exact quota.

export type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

/** Optional so that tests and a build without the binding still run. */
export type RateLimitEnv = {
  /** /auth/google/start and /auth/google/callback: 10 per minute per IP. */
  AUTH_LIMITER?: RateLimiter;
  /** /auth/demo: 5 per minute per IP. */
  DEMO_LIMITER?: RateLimiter;
  /** Writes to /api/*: 120 per minute per session. */
  WRITE_LIMITER?: RateLimiter;
};

/** The binding does not say when a slot frees up, so clients wait one whole period. */
export const RETRY_AFTER_SECONDS = 60;

export const clientIp = (request: Request): string => request.headers.get("cf-connecting-ip") ?? "unknown";

/**
 * True when the request may go on. A failing limiter lets it pass: the session,
 * origin and OAuth checks still apply, and an outage must not lock the owner out.
 */
export async function withinLimit(limiter: RateLimiter | undefined, key: string): Promise<boolean> {
  if (!limiter) return true;
  try {
    return (await limiter.limit({ key })).success;
  } catch (error) {
    console.error("rate_limiter_failed", { error: error instanceof Error ? error.name : "unknown" });
    return true;
  }
}
