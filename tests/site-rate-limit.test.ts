import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createSessionCookie, gateRequest, type AuthEnv } from "../site/auth.ts";
import type { RateLimiter } from "../site/rate-limit.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);

/** In-memory limiter with the same contract as the Cloudflare binding. */
function limiter(max: number): RateLimiter & { keys: Map<string, number> } {
  const keys = new Map<string, number>();
  return { keys, async limit({ key }) { keys.set(key, (keys.get(key) ?? 0) + 1); return { success: keys.get(key)! <= max }; } };
}
function fixture() {
  const limits = { AUTH_LIMITER: limiter(10), DEMO_LIMITER: limiter(5), WRITE_LIMITER: limiter(120) };
  const env: AuthEnv = {
    SESSION_SECRET: "s".repeat(48), ALLOWED_GOOGLE_EMAIL: "dono@example.com", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret", ...limits,
  };
  let reached = 0;
  const send = (method: string, path: string, headers: Record<string, string> = {}) => gateRequest(
    new Request(`${SITE}${path}`, { method, headers: { origin: SITE, "cf-connecting-ip": "203.0.113.7", ...headers } }), env, () => { reached++; return Response.json({ ok: true }); }, { now: () => NOW },
  );
  const session = async (at = NOW) => (await createSessionCookie(new URL(SITE), env, "dono@example.com", at)).split(";")[0];
  return { env, limits, send, session, reached: () => reached };
}
async function statuses(count: number, run: () => Promise<Response>) {
  const seen: number[] = [];
  let last!: Response;
  for (let i = 0; i < count; i++) { last = await run(); seen.push(last.status); }
  return { seen, last };
}

test("Limits: Google sign-in allows 10 requests per minute per IP on each route", async () => {
  const f = fixture();
  for (const path of ["/auth/google/start", "/auth/google/callback"]) {
    const { seen, last } = await statuses(11, () => f.send("GET", path));
    assert.deepEqual(seen, [...Array(10).fill(302), 429], path);
    assert.equal(last.headers.get("retry-after"), "60");
    assert.match(await last.text(), /role="alert">Too many attempts\. Wait a minute and try again\./);
    assert.equal(last.headers.get("referrer-policy"), "same-origin");
  }
  const portuguese = await f.send("GET", "/auth/google/start", { cookie: "locale=pt-BR" });
  assert.match(await portuguese.text(), /Muitas tentativas\. Aguarde um minuto e tente novamente\./);
  assert.equal((await f.send("GET", "/auth/google/start", { "cf-connecting-ip": "203.0.113.8" })).status, 302, "another IP is not affected");
  assert.equal((await f.send("GET", "/auth/login")).status, 200, "the login page itself is not limited");
});

test("Limits: the demo allows 5 starts per minute per IP; refused origins do not count", async () => {
  const f = fixture();
  assert.equal((await f.send("POST", "/auth/demo", { origin: "https://evil.example" })).status, 403);
  assert.equal(f.limits.DEMO_LIMITER.keys.size, 0);
  const { seen, last } = await statuses(6, () => f.send("POST", "/auth/demo"));
  assert.deepEqual(seen, [...Array(5).fill(303), 429]);
  assert.equal(last.headers.getSetCookie().length, 0);
});

test("Limits: 120 API writes per minute per session; reads are free and the key is not the cookie", async () => {
  const f = fixture();
  const cookie = await f.session();
  const { seen, last } = await statuses(121, () => f.send("PATCH", "/api/questions/1", { cookie }));
  assert.ok(seen.slice(0, 120).every((status) => status === 200));
  assert.equal(last.status, 429);
  assert.equal(last.headers.get("retry-after"), "60");
  assert.deepEqual(await last.json(), { error: "Too many changes in a short time. Wait a minute and try again.", code: "RATE_LIMITED" });
  const pt = await f.send("POST", "/api/attempts", { cookie: `${cookie}; locale=pt-BR` });
  assert.equal((await pt.json() as { error: string }).error, "Muitas alterações em pouco tempo. Aguarde um minuto e tente novamente.");
  assert.equal(f.reached(), 120);
  assert.equal((await f.send("GET", "/api/meta", { cookie })).status, 200);
  assert.equal((await f.send("PATCH", "/api/questions/1", { cookie: await f.session(NOW - 5000) })).status, 200, "another session has its own counter");
  const [key] = f.limits.WRITE_LIMITER.keys.keys();
  assert.match(key, /^session:[A-Za-z0-9_-]{43}$/);
  assert.ok(!key.includes(cookie.split("=")[1].slice(0, 20)));
});

test("Limits: a missing or failing binding lets the request through", async () => {
  const f = fixture();
  f.env.DEMO_LIMITER = { limit: async () => { throw new Error("binding down"); } };
  f.env.AUTH_LIMITER = undefined;
  assert.equal((await f.send("POST", "/auth/demo")).status, 303);
  assert.equal((await f.send("GET", "/auth/google/start")).status, 302);
});

test("Limits: wrangler.jsonc declares the three limiters with the documented numbers", () => {
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  for (const [name, limit] of [["AUTH_LIMITER", 10], ["DEMO_LIMITER", 5], ["WRITE_LIMITER", 120]]) {
    assert.match(config, new RegExp(`"name": "${name}", "namespace_id": "\\d+", "simple": \\{ "limit": ${limit}, "period": 60 \\}`));
  }
});
