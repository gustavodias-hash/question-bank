import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { readFileSync } from "node:fs";
import { browserName, normalizeCountry } from "../lib/access-log.ts";
import { gateRequest, type AuthEnv } from "../site/auth.ts";
import { recordAccess } from "../site/access-log.ts";
import { closeSettings, el, mountSettings, settingsEnv } from "./helpers/settings-dom.ts";

afterEach(closeSettings); after(() => settingsEnv.cleanup());

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const env: AuthEnv = { SESSION_SECRET: "s".repeat(48), ALLOWED_GOOGLE_EMAIL: "dono@example.com", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" };

test("Sign-in history: the browser becomes a short name and the country a valid code", () => {
  for (const [agent, expected] of [
    [CHROME, "Chrome 143 · Windows"], [`${CHROME} Edg/143.0.0.0`, "Edge 143 · Windows"], [`${CHROME} OPR/120.0.0.0`, "Opera 120 · Windows"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "Firefox 146 · Linux"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1", "Safari 26 · iOS"],
    ["Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36", "Chrome 143 · Android"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15", "Safari 26 · macOS"],
    ["curl/8.0", null], ["", null], [null, null],
  ] as const) assert.equal(browserName(agent), expected, String(agent));
  assert.deepEqual(["BR", "T1", "XX", "br", "BRA", "", undefined, 7].map(normalizeCountry), ["BR", "T1", null, null, null, null, null, null]);
});

/** Goes through /auth/google/start and the callback, with Google's token endpoint answered here. */
async function googleLogin(email: string) {
  const logins: Request[] = [];
  const claims = Buffer.from(JSON.stringify({ iss: "https://accounts.google.com", aud: "id", exp: NOW / 1000 + 600, email, email_verified: true })).toString("base64url");
  const deps = { now: () => NOW, fetch: async () => Response.json({ id_token: `x.${claims}.x` }), onOwnerLogin: (login: Request) => { logins.push(login); } };
  const app = () => new Response("ok");
  const start = await gateRequest(new Request(`${SITE}/auth/google/start`), env, app, deps);
  const state = new URL(start.headers.get("location")!).searchParams.get("state");
  const cookie = start.headers.getSetCookie()[0].split(";")[0];
  const done = await gateRequest(new Request(`${SITE}/auth/google/callback?code=c&state=${state}`, { headers: { cookie } }), env, app, deps);
  return { logins, done, deps, app };
}

test("Sign-in history: only a finished Google sign-in of the owner is recorded", async () => {
  const owner = await googleLogin("dono@example.com");
  assert.equal(owner.done.headers.get("location"), "/");
  assert.equal(owner.logins.length, 1);
  const denied = await googleLogin("intruso@example.com");
  assert.match(denied.done.headers.get("location") ?? "", /erro=negado/);
  assert.equal(denied.logins.length, 0);
  // Neither the demo nor the local mock sign-in is recorded.
  assert.equal((await gateRequest(new Request(`${SITE}/auth/demo`, { method: "POST", headers: { origin: SITE } }), env, owner.app, owner.deps)).status, 303);
  assert.equal((await gateRequest(new Request("http://localhost:5173/auth/dev-login"), { ...env, LOCAL_MOCK_AUTH: "1" }, owner.app, owner.deps)).status, 302);
  assert.equal(owner.logins.length, 1);
});

test("Sign-in history: the Site sends the country and the browser, never the IP, and a failure is silent", async () => {
  const sent: Array<{ url: string; init: RequestInit }> = [];
  const login = Object.assign(new Request(`${SITE}/auth/google/callback?code=private-code`, { headers: { "user-agent": CHROME, "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "203.0.113.7", cookie: "secret=1" } }), { cf: { country: "BR", city: "Recife" } });
  const api = { fetch: async (url: string, init: RequestInit) => { sent.push({ url, init }); return Response.json({ ok: true }, { status: 201 }); } };
  await recordAccess(login, { API: api, BANCO_QUESTOES_API_SECRET: "api-secret" });
  assert.equal(sent[0].url, "https://banco-questoes-api.internal/v1/access-log");
  assert.deepEqual(JSON.parse(String(sent[0].init.body)), { country: "BR", browser: "Chrome 143 · Windows" });
  assert.deepEqual(sent[0].init.headers, { authorization: "Bearer api-secret", "content-type": "application/json" });
  assert.doesNotMatch(JSON.stringify(sent), /203\.0\.113\.7|Recife|private-code|secret=1/);

  await recordAccess(login, { API: api, BANCO_QUESTOES_API_SECRET: "api-secret", BANCO_QUESTOES_API_URL: "http://127.0.0.1:8787" });
  await recordAccess(login, { API: api });
  assert.equal(sent.length, 1, "local development and an unconfigured Site send nothing");
  await recordAccess(login, { API: { fetch: async () => { throw new Error("down"); } }, BANCO_QUESTOES_API_SECRET: "api-secret" });
  await recordAccess(login, { API: { fetch: async () => new Response(null, { status: 503 }) }, BANCO_QUESTOES_API_SECRET: "api-secret" });
});

test("Sign-in history: the browser can only read it (no POST in app/api)", () => {
  const route = readFileSync(new URL("../app/api/access-log/route.ts", import.meta.url), "utf8");
  assert.deepEqual([...route.matchAll(/export async function (\w+)/g)].map((match) => match[1]), ["GET"]);
});

test("Settings: shows the sign-ins with the country name, and its failure does not affect the page", async () => {
  await mountSettings({ access: [
    { id: 3, accessedAt: "2026-12-04 12:00:00", country: "BR", browser: "Chrome 143 · Windows" },
    { id: 2, accessedAt: "2026-12-03 12:00:00", country: "T1", browser: "Firefox 146 · Linux" },
    { id: 1, accessedAt: "2026-12-02 12:00:00", country: null, browser: null },
  ] });
  const rows = [...el(".settings-access").querySelectorAll("li")].map((row) => [...row.querySelectorAll("span")].map((cell) => cell.textContent));
  assert.deepEqual(rows, [["Brasil", "Chrome 143 · Windows"], ["Rede Tor", "Firefox 146 · Linux"], ["País desconhecido", "Navegador desconhecido"]]);
  assert.match(el(".settings-access time").textContent ?? "", /04\/12\/2026/);
  assert.match(el(".settings-access").textContent ?? "", /nunca o endereço IP/);
  await mountSettings();
  assert.match(el(".settings-access").textContent ?? "", /Nenhum login gravado ainda/);
  await mountSettings({ accessError: "indisponível", locale: "en" });
  assert.match(el('.settings-access [role="alert"]').textContent ?? "", /Could not load the sign-in history\./);
  assert.ok(el(".settings-maintenance"));
});
