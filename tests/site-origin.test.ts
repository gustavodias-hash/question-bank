import assert from "node:assert/strict";
import test from "node:test";
import { createSessionCookie, gateRequest, type AuthEnv } from "../site/auth.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const env: AuthEnv = { SESSION_SECRET: "s".repeat(48), ALLOWED_GOOGLE_EMAIL: "dono@example.com" };
const deps = { now: () => NOW };
const cookie = (await createSessionCookie(new URL(SITE), env, "dono@example.com", NOW)).split(";")[0];

async function send(method: string, path: string, headers: Record<string, string> = {}) {
  let reached = 0;
  const response = await gateRequest(new Request(`${SITE}${path}`, { method, headers }), env, () => { reached++; return Response.json({ ok: true }); }, deps);
  return { response, reached };
}

test("Origin: every write to /api/* needs this Site's origin, with or without a session", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    for (const [label, headers] of Object.entries<Record<string, string>>({
      "no origin": {}, "other site": { origin: "https://evil.example" }, "null origin": { origin: "null" },
      "same host over http": { origin: SITE.replace("https", "http") }, "sibling subdomain": { "sec-fetch-site": "same-site" },
      // Origin decides when both are present.
      "foreign origin with a forged fetch header": { origin: "https://evil.example", "sec-fetch-site": "same-origin" },
    })) {
      for (const session of [{}, { cookie }] as Array<Record<string, string>>) {
        const { response, reached } = await send(method, "/api/questions/7", { ...headers, ...session });
        assert.equal(response.status, 403, `${method} ${label}`);
        assert.equal(reached, 0);
        assert.deepEqual(await response.json(), { error: "Origin not allowed.", code: "ORIGIN_NOT_ALLOWED" });
      }
    }
    assert.equal((await send(method, "/api/questions/7", { origin: SITE, cookie })).reached, 1, method);
    assert.equal((await send(method, "/api/questions/7", { "sec-fetch-site": "same-origin", cookie })).reached, 1, method);
    assert.equal((await send(method, "/api/questions/7", { origin: SITE })).response.status, 401, "same origin still needs a session");
  }
  const pt = await send("POST", "/api/attempts", { cookie: `${cookie}; locale=pt-BR` });
  assert.equal((await pt.response.json() as { error: string }).error, "Origem não permitida.");
});

test("Origin: writes to /auth/* are refused the same way, and reads need no origin", async () => {
  for (const path of ["/auth/logout", "/auth/demo", "/auth/login", "/auth/google/start", "/auth/google/callback"]) {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      assert.equal((await send(method, path)).response.status, 403, `${method} ${path}`);
      assert.equal((await send(method, path, { origin: "https://evil.example", cookie })).response.status, 403, `${method} ${path}`);
    }
  }
  assert.equal((await send("POST", "/auth/logout", { origin: SITE, cookie })).response.status, 303);
  assert.equal((await send("GET", "/api/meta", { cookie })).reached, 1);
  assert.equal((await send("GET", "/api/meta", { cookie, origin: "https://evil.example" })).reached, 1, "CORS already hides the answer of a read");
});
