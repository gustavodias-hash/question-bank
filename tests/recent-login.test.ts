import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { act } from "react";
import { DEMO_SESSION_EMAIL, RECENT_LOGIN_SECONDS, SESSION_MAX_AGE_SECONDS, USER_RECENT_LOGIN_HEADER, createDemoSessionCookie, createSessionCookie, gateRequest, signToken, verifyToken, type AuthEnv } from "../site/auth.ts";
import { button, click, closeHistory, el, historyDocument, historyEnv, mountHistory } from "./helpers/history-dom.ts";

afterEach(closeHistory); after(() => historyEnv.cleanup());

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const env: AuthEnv = { SESSION_SECRET: "s".repeat(48), ALLOWED_GOOGLE_EMAIL: "dono@example.com" };

/** What the gate tells the app about the login, for a cookie used `later` seconds after NOW. */
async function recentHeader(cookie: string, later = 0) {
  let seen: string | null | undefined;
  await gateRequest(new Request(`${SITE}/history`, { headers: { cookie, [USER_RECENT_LOGIN_HEADER]: "1" } }), env, (request) => { seen = request.headers.get(USER_RECENT_LOGIN_HEADER); return new Response("ok"); }, { now: () => NOW + later * 1000 });
  return seen;
}
const owner = async () => (await createSessionCookie(new URL(SITE), env, "dono@example.com", NOW)).split(";")[0];

test("Recent login: the session lasts 30 days and records when the owner signed in", async () => {
  assert.equal(SESSION_MAX_AGE_SECONDS, 30 * 24 * 60 * 60);
  const payload = await verifyToken("session", (await owner()).split("=")[1], env.SESSION_SECRET!, NOW);
  assert.equal(payload?.auth_time, NOW / 1000);
  assert.equal(Number(payload?.exp) - Number(payload?.auth_time), SESSION_MAX_AGE_SECONDS);
});

test("Recent login: the gate marks the first 15 minutes only, and a client cannot forge the mark", async () => {
  const cookie = await owner();
  assert.equal(await recentHeader(cookie), "1");
  assert.equal(await recentHeader(cookie, RECENT_LOGIN_SECONDS), "1");
  assert.equal(await recentHeader(cookie, RECENT_LOGIN_SECONDS + 1), null);
  const token = async (payload: Record<string, unknown>) => `__Host-banco_session=${await signToken("session", { v: 1, role: "owner", email: "dono@example.com", iat: NOW / 1000, exp: NOW / 1000 + 180 * 86400, ...payload }, env.SESSION_SECRET!)}`;
  assert.equal(await recentHeader(await token({})), null, "a 180-day session from before stays valid, but never counts as recent");
  assert.equal(await recentHeader(await token({ auth_time: NOW / 1000 + 3600 })), null, "a sign-in in the future");
  const demo = (await createDemoSessionCookie(new URL(SITE), env, NOW)).split(";")[0];
  assert.equal(await recentHeader(demo), null, DEMO_SESSION_EMAIL);
});

test("Recent login: the interface explains the refusal and offers a sign-in that returns to the same screen", async () => {
  await mountHistory({ shell: true });
  const base = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => init?.method === "DELETE"
    ? Response.json({ error: "Nada foi alterado.", code: "REAUTH_REQUIRED", loginUrl: "/auth/google/start" }, { status: 401 })
    : base(input, init)) as typeof fetch;
  historyEnv.window.history.replaceState(null, "", "/history?result=ERRO&page=2");
  await button("Excluir", el('[data-attempt-id="601"]'));
  assert.equal(historyDocument.querySelector("[data-reauth-dialog]"), null);
  await button("Excluir 1");
  const dialog = el("[data-reauth-dialog]");
  assert.match(dialog.textContent ?? "", /Entre novamente para continuar/);
  assert.match(dialog.textContent ?? "", /exige um login de até 15 minutos atrás/);
  assert.equal(dialog.querySelector("a")?.getAttribute("href"), `/auth/google/start?return_to=${encodeURIComponent("/history?result=ERRO&page=2")}`);
  // The dialog must not close on this click: removing or clearing the link would cancel the navigation.
  const link = dialog.querySelector("a")!;
  historyEnv.window.addEventListener("click", (event) => event.preventDefault(), { once: true });
  await click(link);
  assert.equal(el("[data-reauth-dialog] a"), link);
  assert.match(link.getAttribute("href") ?? "", /^\/auth\/google\/start\?return_to=/);
  await button("Agora não", dialog);
  assert.equal(historyDocument.querySelector("[data-reauth-dialog]"), null);
});

test("Recent login: other 401 answers do not open the dialog", async () => {
  await mountHistory({ shell: true });
  const base = globalThis.fetch;
  for (const body of [{ error: "Sessão expirada. Entre novamente." }, { code: "REAUTH_REQUIRED", loginUrl: "https://evil.example/" }]) {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => init?.method === "DELETE" ? Response.json(body, { status: 401 }) : base(input, init)) as typeof fetch;
    await act(async () => {});
    if (!historyDocument.querySelector('[role="alertdialog"]')) await button("Excluir", el('[data-attempt-id="601"]'));
    await button("Excluir 1");
    assert.equal(historyDocument.querySelector("[data-reauth-dialog]"), null);
  }
});
