import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as i18nConfig from "../lib/i18n/config.ts";
import * as demoHandler from "../lib/demo/handler.ts";
import * as recentLogin from "../lib/server/recent-login.ts";
import * as siteAuth from "../site/auth.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createUiLoader } from "./helpers/ui-module.ts";

type Recorded = { via: "binding" | "fetch"; url: string; authorization: string | null; origin: string | null; browserAuthorization: string | null; body: string };
type Env = { LOCAL_MOCK_AUTH?: string; BANCO_QUESTOES_API_SECRET?: string; BANCO_QUESTOES_API_URL?: string; API?: { fetch: (url: URL, init: RequestInit) => Promise<Response> } };

// Production default: Service Binding env.API, no BANCO_QUESTOES_API_URL.
function fixture() {
  let user = true, workerStatus = 200, recent = true;
  let role: string | undefined = "owner";
  const calls: Recorded[] = [];
  const record = (via: Recorded["via"]) => async (url: URL, init: RequestInit) => {
    const headers = new Headers(init.headers);
    calls.push({ via, url: url.href, authorization: headers.get("authorization"), origin: headers.get("x-banco-site-origin"), browserAuthorization: headers.get("x-browser-authorization"), body: init.body ? new TextDecoder().decode(init.body as ArrayBuffer) : "" });
    return Response.json(workerStatus === 401 ? {error:"Unauthorized"} : {ok:true}, {status:workerStatus});
  };
  const env: Env = { BANCO_QUESTOES_API_SECRET: "secret-only-on-server", API: { fetch: record("binding") } };
  const source = ts.transpileModule(readFileSync("lib/server/api-proxy.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const fixtureModule = { exports: {} as { proxyDomainRequest: (request: Request) => Promise<Response> } };
  runInNewContext(source, {
    module: fixtureModule, exports: fixtureModule.exports, URL, Headers, Request, Response, AbortSignal, crypto:globalThis.crypto, console:{error:()=>{}},
    require: (name: string) => name === "cloudflare:workers" ? { env } : name === "@/lib/i18n/config" ? i18nConfig : name === "@/lib/i18n/default-locale" ? { DEFAULT_LOCALE: "pt-BR" } : name === "@/lib/demo/handler" ? demoHandler : name === "@/lib/server/recent-login" ? recentLogin : name === "@/site/auth" ? siteAuth : { getSessionUser: async () => user ? { email: "owner@example.com", role, recentLogin: recent } : null },
    fetch: record("fetch"),
  });
  return { request: fixtureModule.exports.proxyDomainRequest, calls, env, unauthorized: () => {user = false;}, failWorker: () => {workerStatus = 401;}, asRole: (value: string | undefined) => {role = value;}, oldLogin: () => {recent = false;} };
}

test("adapter forwards through the Service Binding without passing on browser credentials", async () => {
  const f = fixture();
  const response = await f.request(new Request("https://banco-questoes.example.workers.dev/api/questions?page=2", {
    method:"POST", headers:{"content-type":"application/json",origin:"https://banco-questoes.example.workers.dev",authorization:"Bearer browser-token","x-browser-authorization":"browser-token"},
    body:JSON.stringify({statement:"QA"}),
  }));
  assert.equal(response.status, 200);
  const payload = await response.text();
  assert.deepEqual(JSON.parse(payload), {ok:true});
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].via, "binding");
  assert.equal(f.calls[0].url, "https://banco-questoes-api.internal/v1/questions?page=2");
  assert.equal(f.calls[0].authorization, "Bearer secret-only-on-server");
  assert.equal(f.calls[0].origin, "https://banco-questoes.example.workers.dev");
  assert.equal(f.calls[0].browserAuthorization, null);
  assert.equal(f.calls[0].body, JSON.stringify({statement:"QA"}));
  assert.doesNotMatch(payload, /secret-only-on-server/);
});

test("adapter blocks visitors and missing configuration, and a Worker failure is closed", async () => {
  const guest = fixture(); guest.unauthorized();
  assert.equal((await guest.request(new Request("https://site.qa/api/meta"))).status, 401);
  assert.equal(guest.calls.length, 0);

  const noBinding = fixture(); delete noBinding.env.API;
  assert.equal((await noBinding.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(noBinding.calls.length, 0);

  const noSecret = fixture(); delete noSecret.env.BANCO_QUESTOES_API_SECRET;
  assert.equal((await noSecret.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(noSecret.calls.length, 0);

  const failed = fixture(); failed.failWorker();
  const response = await failed.request(new Request("https://site.qa/api/meta"));
  assert.equal(response.status, 502);
  assert.equal(failed.calls.length, 1);
  assert.doesNotMatch(await response.text(), /secret-only-on-server/);
});

test("adapter uses the HTTP Worker on loopback only when the request itself arrives over loopback", async () => {
  const local = fixture();
  local.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  assert.equal((await local.request(new Request("http://localhost:5173/api/meta"))).status, 200);
  assert.equal(local.calls[0].via, "fetch");
  assert.equal(local.calls[0].url, "http://127.0.0.1:8787/v1/meta");

  // A hosted Site with the variable set fails closed instead of calling loopback or the binding.
  const hosted = fixture();
  hosted.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  assert.equal((await hosted.request(new Request("https://site.qa/api/meta"))).status, 503);
  assert.equal(hosted.calls.length, 0);

  for (const target of ["https://example.invalid/", "http://banco-questoes-api-v2.example.workers.dev/", "http://127.0.0.1:8787/v1/"]) {
    const misconfigured = fixture();
    misconfigured.env.BANCO_QUESTOES_API_URL = target;
    assert.equal((await misconfigured.request(new Request("http://localhost:5173/api/meta"))).status, 503, target);
    assert.equal(misconfigured.calls.length, 0, target);
  }
});

const DESTRUCTIVE: Array<[string, string, unknown?]> = [
  ["DELETE", "/api/attempts", { mode: "all", expectedCount: 3 }], ["DELETE", "/api/base-texts?id=1"], ["DELETE", "/api/media/1"], ["DELETE", "/api/questions/1?permanent=1"],
  ["DELETE", "/api/settings/entities?kind=topic&id=1"], ["DELETE", "/api/simulations/1?permanent=1"],
  ["POST", "/api/maintenance", { action: "clear-logs" }], ["POST", "/api/maintenance", { action: "cleanup-import", importId: 1 }], ["POST", "/api/settings/entities/bulk", { kind: "topic", ids: [1] }],
  ["PATCH", "/api/questions/bulk", { ids: [1], action: "delete" }], ["PATCH", "/api/questions/bulk", { ids: [1], action: ["delete"] }], ["PATCH", "/api/questions/bulk", { ids: [1], action: "discipline", value: 2 }],
  ["PATCH", "/api/questions/bulk", { ids: [1], action: "topic", value: 2 }], ["PATCH", "/api/settings/entities", { kind: "topic", id: 1, action: "merge", targetId: 2 }], ["PATCH", "/api/imports/1", { action: "cancel" }],
];
const EVERYDAY: Array<[string, string, unknown?]> = [
  ["GET", "/api/questions/1?impact=1"], ["POST", "/api/attempts", { questionId: 1 }], ["POST", "/api/questions", { statement: "QA" }], ["PATCH", "/api/questions/1", { statement: "QA" }], ["PATCH", "/api/questions/bulk", { ids: [1], action: "status", value: "Ativa" }],
  ["PATCH", "/api/settings/entities", { kind: "topic", id: 1, name: "QA" }], ["PATCH", "/api/settings/entities", { kind: "topic", id: 1, action: "toggle" }], ["PATCH", "/api/imports/1", { action: "confirm", candidateIds: [1] }],
  ["PATCH", "/api/imports/1/reviews", { candidates: [] }], ["POST", "/api/media", { any: "body" }], ["PATCH", "/api/simulations/1", { action: "finish" }],
];

test("adapter: requests that erase data need a sign-in from the last 15 minutes; everyday ones do not", async () => {
  const send = (f: ReturnType<typeof fixture>, [method, path, body]: [string, string, unknown?], origin = "https://site.qa", cookie = "locale=en") =>
    f.request(new Request(`${origin}${path}`, { method, headers: { "content-type": "application/json", cookie }, body: body === undefined ? undefined : JSON.stringify(body) }));
  for (const operation of DESTRUCTIVE) {
    const old = fixture(); old.oldLogin();
    const refused = await send(old, operation);
    assert.equal(refused.status, 401, operation.join(" "));
    assert.deepEqual(await refused.json(), { error: "This action erases data and needs a sign-in from the last 15 minutes. Nothing was changed.", code: "REAUTH_REQUIRED", loginUrl: "/auth/google/start" });
    assert.equal(old.calls.length, 0, "nothing reaches the API Worker");
    const recent = fixture();
    assert.equal((await send(recent, operation)).status, 200, operation.join(" "));
    assert.equal(recent.calls[0].body, operation[2] === undefined ? "" : JSON.stringify(operation[2]), "the body still arrives whole");
  }
  for (const operation of EVERYDAY) {
    const old = fixture(); old.oldLogin();
    assert.equal((await send(old, operation)).status, 200, operation.join(" "));
    assert.equal(old.calls.length, 1);
  }
  const local = fixture(); local.oldLogin(); local.env.LOCAL_MOCK_AUTH = "1"; local.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  const portuguese = await (await send(local, DESTRUCTIVE[0], "http://localhost:5173", "locale=pt-BR")).json() as { error: string; loginUrl: string };
  assert.equal(portuguese.loginUrl, "/auth/dev-login", "the local mock sign-in, only on loopback");
  assert.match(portuguese.error, /exige um login de até 15 minutos atrás/);
});

test("adapter: a demo session never reaches the API Worker (zero calls) and is answered by the demo layer", async () => {
  const demo = fixture(); demo.asRole("demo");
  // Even a fully configured Site (binding, secret and a loopback URL) must not be used.
  demo.env.BANCO_QUESTOES_API_URL = "http://127.0.0.1:8787/";
  const reads = ["/api/meta", "/api/dashboard", "/api/questions?page=1&pageSize=25", "/api/questions/115", "/api/statistics", "/api/review?limit=100",
    "/api/attempts?limit=5", "/api/simulations", "/api/simulations/1", "/api/base-texts?summary=1", "/api/classifications", "/api/imports",
    "/api/settings/entities", "/api/media?owner=question&id=115", "/api/media/9003"];
  for (const path of reads) {
    const response = await demo.request(new Request(`http://localhost:5173${path}`, { headers: { cookie: "locale=en" } }));
    assert.equal(response.status, 200, path);
  }
  const image = await demo.request(new Request("https://site.qa/api/media/9003"));
  assert.equal(image.headers.get("content-type"), "image/svg+xml");
  const answer = await demo.request(new Request("https://site.qa/api/attempts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ questionId: 115, selectedOption: "C", confidence: "Seguro" }) }));
  assert.equal(answer.status, 201);
  for (const [method, path] of [["POST", "/api/questions"], ["PATCH", "/api/questions/101"], ["DELETE", "/api/media/9001"], ["POST", "/api/media"], ["PATCH", "/api/base-texts"], ["POST", "/api/settings/entities"]]) {
    const refused = await demo.request(new Request(`https://site.qa${path}`, { method, headers: { "content-type": "application/json", cookie: "locale=en" }, body: "{}" }));
    assert.equal(refused.status, 403, `${method} ${path}`);
    const body = await refused.json() as { error: string; code: string };
    assert.equal(body.error, "Demo changes are saved only in your browser. Reload the page and try again.");
    assert.equal(body.code, "DEMO_READ_ONLY");
  }
  // Impact previews and every other write method stay on the demo layer too.
  for (const [method, path] of [["GET", "/api/questions/101?impact=1"], ["DELETE", "/api/simulations/1?permanent=1"], ["DELETE", "/api/attempts"], ["PATCH", "/api/imports/1"], ["POST", "/api/maintenance"]]) {
    const refused = await demo.request(new Request(`https://site.qa${path}`, { method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : "{}" }));
    assert.equal(refused.status, 403, `${method} ${path}`);
  }
  assert.equal(demo.calls.length, 0);
});

test("adapter: the local browser interceptor is mounted only in a demo session (never for the owner)", async () => {
  const load = createUiLoader({
    "next/navigation": { usePathname: () => "/" },
    "next-themes": { useTheme: () => ({ theme: "light", setTheme: () => {} }) },
    "@/hooks/use-webmcp-tools": { useWebMcpTools: () => {} },
  }, { locale: "en" });
  const { AppShell } = load<typeof import("../components/shell/app-shell.tsx")>("components/shell/app-shell.tsx");
  const source = readFileSync("components/shell/app-shell.tsx", "utf8");
  // DemoRuntime (which patches fetch) lives only inside the demo banner branch.
  const branch = source.slice(source.indexOf("{demoMode ? ("), source.indexOf(") : null}", source.indexOf("{demoMode ? (")));
  assert.ok(branch.includes("<DemoRuntime />"));
  assert.equal(source.match(/<DemoRuntime/g)?.length, 1, "rendered in exactly one place");
  const owner = renderToStaticMarkup(createElement(AppShell, null, "Content"));
  assert.doesNotMatch(owner, /data-demo-reset|shell-demo-banner/);
  assert.match(renderToStaticMarkup(createElement(AppShell as (props: { demoMode?: boolean; children?: unknown }) => ReturnType<typeof AppShell>, { demoMode: true }, "Content")), /data-demo-reset/);
});

test("adapter: a missing or unexpected role fails closed to the demo layer", async () => {
  for (const role of [undefined, "", "admin", "Owner"]) {
    const f = fixture(); f.asRole(role);
    const response = await f.request(new Request("https://site.qa/api/questions", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
    assert.equal(response.status, 403, String(role));
    assert.equal(f.calls.length, 0, String(role));
  }
  const owner = fixture();
  assert.equal((await owner.request(new Request("https://site.qa/api/meta"))).status, 200);
  assert.equal(owner.calls.length, 1, "owner still reaches the API Worker");
});
