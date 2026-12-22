import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { privacyMessages, PRIVACY_CONTACT, PRIVACY_UPDATED } from "../lib/i18n/privacy.ts";
import { logRequest, logRoute } from "../lib/request-log.ts";
import { gateRequest, type AuthEnv } from "../site/auth.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const env: AuthEnv = { SESSION_SECRET: "s".repeat(48), ALLOWED_GOOGLE_EMAIL: "dono@example.com" };
const visit = (path: string, init: RequestInit = {}) => gateRequest(new Request(`${SITE}${path}`, init), env, () => { throw new Error("the app must not be reached"); });

test("Privacy: the page is public for GET and HEAD only, without reaching the app", async () => {
  const page = await visit("/privacy");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<html lang="en">/);
  assert.match(html, new RegExp(`mailto:${PRIVACY_CONTACT}`));
  assert.doesNotMatch(html, /<script/);
  assert.match(page.headers.get("content-security-policy") ?? "", /script-src 'none'/);
  assert.equal(page.headers.get("set-cookie"), null, "reading the page sets no cookie");
  assert.equal((await visit("/privacy", { method: "HEAD" })).status, 200);
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) assert.equal((await visit("/privacy", { method })).status, 401, method);
  for (const path of ["/privacy/", "/privacy/x", "/privacyx", "//privacy"]) assert.equal((await visit(path)).status, 302, path);
});

test("Privacy: both languages, saved theme and the same date", async () => {
  const pt = await visit("/privacy?lang=pt-BR", { headers: { cookie: "theme=dark" } });
  const html = await pt.text();
  assert.match(html, /<html lang="pt-BR" data-theme="dark">/);
  assert.match(html, /<h1>Privacidade<\/h1>[\s\S]*21 de dezembro de 2026/);
  assert.match(pt.headers.get("set-cookie") ?? "", /^locale=pt-BR;/);
  assert.equal(privacyMessages.en.sections.length, privacyMessages["pt-BR"].sections.length);
  privacyMessages.en.sections.forEach((section, index) => assert.equal(section.items.length, privacyMessages["pt-BR"].sections[index].items.length, section.title));
  assert.match(readFileSync("docs/privacy.md", "utf8"), new RegExp(PRIVACY_UPDATED));
});

test("Privacy: the login and the sidebar link to the page", async () => {
  assert.match(await (await visit("/auth/login")).text(), /<a href="\/privacy">Privacy<\/a>/);
  assert.match(readFileSync("components/shell/app-shell.tsx", "utf8"), /href="\/privacy"/);
});

test("Logs: one line per request, without identifiers, query, IP or free text", () => {
  assert.equal(logRoute("/v1/questions/123"), "/v1/questions/:id");
  assert.equal(logRoute("/someone@example.com/Nome%20Completo"), "/:other/:other");
  assert.equal(logRoute("/"), "/");
  const original = console.log, lines: unknown[] = [];
  console.log = (line: unknown) => { lines.push(line); };
  try { logRequest({ worker: "site", id: "ray", method: "GET", pathname: "/history", status: 200, startedAt: Date.now() }); } finally { console.log = original; }
  assert.deepEqual(Object.keys(lines[0] as object), ["event", "worker", "id", "method", "route", "status", "ms"]);
  for (const file of ["wrangler.jsonc", "worker/wrangler.jsonc"]) {
    const config = readFileSync(file, "utf8");
    assert.match(config, /"invocation_logs": false/, file);
    assert.match(config, /"redact_query_string": true/, file);
  }
  assert.match(readFileSync("wrangler.jsonc", "utf8"), /"traces": \{ "enabled": false \}/);
});
