import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { SESSION_MAX_AGE_SECONDS, gateRequest, signToken, type AuthEnv } from "../site/auth.ts";
import { contentSecurityPolicy, createNonce, withSecurityHeaders } from "../site/security-headers.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const env: AuthEnv = { SESSION_SECRET: "s".repeat(48), ALLOWED_GOOGLE_EMAIL: "dono@example.com" };
const deps = { now: () => NOW };
const EVERYWHERE = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "cross-origin-opener-policy": "same-origin",
};

async function ownerCookie() {
  const token = await signToken("session", { v: 1, role: "owner", email: "dono@example.com", iat: NOW / 1000, exp: NOW / 1000 + SESSION_MAX_AGE_SECONDS }, env.SESSION_SECRET!);
  return `__Host-banco_session=${token}`;
}
const directive = (csp: string, name: string) => csp.split("; ").find((part) => part.startsWith(`${name} `))?.slice(name.length + 1);
function assertBase(response: Response, label: string) {
  for (const [name, value] of Object.entries(EVERYWHERE)) assert.equal(response.headers.get(name), value, `${label}: ${name}`);
  assert.match(response.headers.get("permissions-policy") ?? "", /camera=\(\).*geolocation=\(\).*microphone=\(\)/, label);
  const csp = response.headers.get("content-security-policy") ?? "";
  for (const [name, value] of [["default-src", "'self'"], ["object-src", "'none'"], ["base-uri", "'none'"], ["frame-ancestors", "'none'"], ["form-action", "'self'"]]) assert.equal(directive(csp, name), value, `${label}: ${name}`);
  assert.doesNotMatch(directive(csp, "script-src") ?? "'unsafe-inline'", /unsafe-inline|unsafe-eval/, label);
  return csp;
}

test("Headers: a page gets every header and a CSP whose nonce is the one the app received", async () => {
  const cookie = await ownerCookie();
  const nonces = new Set<string>();
  for (let i = 0; i < 2; i++) {
    let seen: Headers | undefined;
    const response = await gateRequest(new Request(`${SITE}/bank`, { headers: { cookie, "x-nonce": "forged", "content-security-policy": "script-src 'nonce-forged'" } }), env, (request) => {
      seen = request.headers;
      return new Response("<html></html>", { headers: { "content-type": "text/html" } });
    }, deps);
    const csp = assertBase(response, "page");
    assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    const nonce = seen!.get("x-nonce")!;
    assert.notEqual(nonce, "forged");
    assert.equal(directive(csp, "script-src"), `'self' 'nonce-${nonce}'`);
    assert.equal(seen!.get("content-security-policy"), csp, "vinext stamps its inline scripts with the nonce of this header");
    nonces.add(nonce);
  }
  assert.equal(nonces.size, 2, "one nonce per response");
});

test("Headers: API answers, redirects and refusals from the gate carry the headers and allow no script", async () => {
  const unreachable = () => { throw new Error("the app must not run"); };
  const api = await gateRequest(new Request(`${SITE}/api/meta`), env, unreachable, deps);
  assert.equal(api.status, 401);
  const redirect = await gateRequest(new Request(`${SITE}/bank`), env, unreachable, deps);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get("location"), "/auth/login?return_to=%2Fbank");
  const legacy = await gateRequest(new Request(`${SITE}/resolver`), env, unreachable, deps);
  assert.equal(legacy.status, 308);
  for (const [label, response] of Object.entries({ api, redirect, legacy })) assert.equal(directive(assertBase(response, label), "script-src"), "'none'", label);
  const json = await gateRequest(new Request(`${SITE}/api/meta`, { headers: { cookie: await ownerCookie() } }), env, () => Response.json({ ok: true }), deps);
  assertBase(json, "signed-in API");
  assert.deepEqual(await json.json(), { ok: true });
});

test("Headers: the login page keeps Referrer-Policy same-origin, its cookies and no script", async () => {
  const login = await gateRequest(new Request(`${SITE}/auth/login?lang=pt-BR`), env, () => { throw new Error("no app"); }, deps);
  assert.equal(login.status, 200);
  assert.equal(directive(assertBase(login, "login"), "script-src"), "'none'");
  // With no-referrer Chrome posts the demo form with Origin: null, which the gate refuses.
  assert.equal(login.headers.get("referrer-policy"), "same-origin");
  assert.equal(login.headers.getSetCookie().length, 1);
  assert.doesNotMatch(await login.text(), /<script/);
});

test("Headers: a stricter CSP set by a route is kept, and an upgrade response is not touched", () => {
  const media = withSecurityHeaders(new Response("x", { headers: { "content-security-policy": "sandbox" } }), createNonce());
  assert.equal(media.headers.get("content-security-policy"), "sandbox");
  assert.equal(media.headers.get("x-content-type-options"), "nosniff");
  const upgrade = { status: 101 } as Response;
  assert.equal(withSecurityHeaders(upgrade), upgrade);
  assert.match(createNonce(), /^[A-Za-z0-9+/]{24}$/);
  assert.match(contentSecurityPolicy("abc"), /img-src 'self' blob: data:/);
});

test("Headers: static files get theirs from public/_headers, with the immutable cache of hashed assets", () => {
  const file = readFileSync(new URL("../public/_headers", import.meta.url), "utf8").replace(/\r/g, "");
  const [, everything] = file.split("\n/*\n");
  for (const line of ["X-Content-Type-Options: nosniff", "Strict-Transport-Security: max-age=31536000; includeSubDomains", "Referrer-Policy: strict-origin-when-cross-origin"]) assert.ok(everything.includes(line), line);
  assert.match(everything, /Content-Security-Policy: default-src 'self';.*frame-ancestors 'none'/);
  assert.match(file, /\n\/_next\/static\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
});

test("Headers: eval is allowed only by the development build", () => {
  const vars = process.env as Record<string, string | undefined>;
  const before = vars.NODE_ENV;
  try {
    vars.NODE_ENV = "development";
    assert.match(contentSecurityPolicy("n"), /script-src 'self' 'nonce-n' 'unsafe-eval'/);
    assert.match(contentSecurityPolicy(), /script-src 'none'/);
    vars.NODE_ENV = "production";
    assert.doesNotMatch(contentSecurityPolicy("n"), /unsafe-eval/);
  } finally {
    if (before === undefined) delete vars.NODE_ENV; else vars.NODE_ENV = before;
  }
});
