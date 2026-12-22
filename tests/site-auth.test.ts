import assert from "node:assert/strict";
import test from "node:test";
import {
  DEMO_SESSION_EMAIL, DEMO_SESSION_MAX_AGE_SECONDS, LOCAL_DEV_EMAIL, SESSION_MAX_AGE_SECONDS, USER_EMAIL_HEADER, USER_ROLE_HEADER,
  authorizedEmailFromClaims, createSessionCookie, gateRequest, handleAuthRoute, safeReturnTo, sessionEmail, sessionIdentity, signToken, verifyToken,
  type AuthEnv,
} from "../site/auth.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const env: AuthEnv = {
  GOOGLE_CLIENT_ID: "client-123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "google-secret",
  SESSION_SECRET: "s".repeat(48),
  ALLOWED_GOOGLE_EMAIL: "Dono@Example.com ",
};
const localEnv: AuthEnv = { ...env, LOCAL_MOCK_AUTH: "1" };
const deps = { now: () => NOW };

function setCookies(response: Response): string[] {
  return response.headers.getSetCookie();
}
function cookieValue(response: Response, name: string): string {
  const cookie = setCookies(response).find((value) => value.startsWith(`${name}=`));
  assert.ok(cookie, `cookie ${name} ausente`);
  return cookie.slice(name.length + 1).split(";")[0];
}
function idToken(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256" })}.${part(claims)}.assinatura`;
}
const validClaims = { iss: "https://accounts.google.com", aud: env.GOOGLE_CLIENT_ID, exp: NOW / 1000 + 3600, email: "dono@example.com", email_verified: true };

async function signedIn(base = SITE, authEnv = env, email = "dono@example.com"): Promise<string> {
  const token = await signToken("session", { v: 1, email, iat: NOW / 1000, exp: NOW / 1000 + SESSION_MAX_AGE_SECONDS }, authEnv.SESSION_SECRET!);
  return `${base.startsWith("https:") ? "__Host-banco_session" : "banco_session"}=${token}`;
}

/** Runs /auth/google/start, then the callback with Google's mocked token response. */
async function googleRoundTrip(tokenResponse: Response | Error | ((signal: AbortSignal | null | undefined) => Promise<Response>), authEnv = env, tamperState = false) {
  const start = await handleAuthRoute(new Request(`${SITE}/auth/google/start?return_to=/bank%3Fpage%3D2`), authEnv, deps);
  assert.ok(start);
  const location = new URL(start.headers.get("location")!);
  const state = location.searchParams.get("state")!;
  const oauth = cookieValue(start, "__Host-banco_oauth");
  const sent: Array<{ url: string; body: URLSearchParams }> = [];
  const fetchMock = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: new URLSearchParams(String(init.body)) });
    if (tokenResponse instanceof Error) throw tokenResponse;
    if (typeof tokenResponse === "function") return tokenResponse(init.signal);
    return tokenResponse;
  }) as typeof fetch;
  const callback = await handleAuthRoute(new Request(`${SITE}/auth/google/callback?code=abc&state=${tamperState ? "outro" : state}`, {
    headers: { cookie: `__Host-banco_oauth=${oauth}` },
  }), authEnv, { ...deps, fetch: fetchMock });
  assert.ok(callback);
  return { start, location, callback, sent };
}

test("Auth: a signed token rejects tampering, expiry and a purpose change", async () => {
  const secret = env.SESSION_SECRET!;
  const token = await signToken("session", { email: "a@b.c", exp: NOW / 1000 + 60 }, secret);
  assert.equal((await verifyToken("session", token, secret, NOW))?.email, "a@b.c");
  assert.equal(await verifyToken("session", token, secret, NOW + 61_000), null);
  assert.equal(await verifyToken("oauth", token, secret, NOW), null);
  assert.equal(await verifyToken("session", token, "x".repeat(48), NOW), null);
  const [body, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ email: "intruso@b.c", exp: NOW / 1000 + 60 })).toString("base64url");
  assert.equal(await verifyToken("session", `${forged}.${signature}`, secret, NOW), null);
  assert.equal(await verifyToken("session", `${body}.${signature}.extra`, secret, NOW), null);
});

test("Auth: Google claims require issuer, aud, validity, email_verified true and an allowed e-mail", () => {
  assert.equal(authorizedEmailFromClaims(validClaims, env, NOW), "dono@example.com");
  assert.equal(authorizedEmailFromClaims({ ...validClaims, email: " DONO@example.com" }, env, NOW), "dono@example.com");
  for (const bad of [
    { email_verified: false }, { email_verified: "true" }, { email_verified: undefined },
    { email: "outra@example.com" }, { aud: "outro-cliente" }, { iss: "https://evil.example" }, { exp: NOW / 1000 - 1 },
  ]) assert.equal(authorizedEmailFromClaims({ ...validClaims, ...bad }, env, NOW), null, JSON.stringify(bad));
  assert.equal(authorizedEmailFromClaims(validClaims, { ...env, ALLOWED_GOOGLE_EMAIL: "" }, NOW), null);
});

test("Auth: start redirects to Google with PKCE S256, state and a 10-minute __Host- OAuth cookie", async () => {
  const { start, location } = await googleRoundTrip(Response.json({ id_token: idToken(validClaims) }));
  assert.equal(start.status, 302);
  assert.equal(`${location.origin}${location.pathname}`, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(location.searchParams.get("client_id"), env.GOOGLE_CLIENT_ID);
  assert.equal(location.searchParams.get("redirect_uri"), `${SITE}/auth/google/callback`);
  assert.equal(location.searchParams.get("response_type"), "code");
  assert.equal(location.searchParams.get("scope"), "openid email");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.match(location.searchParams.get("code_challenge")!, /^[A-Za-z0-9_-]{43}$/);
  assert.match(location.searchParams.get("state")!, /^[A-Za-z0-9_-]{43}$/);
  const cookie = setCookies(start).find((value) => value.startsWith("__Host-banco_oauth="))!;
  assert.match(cookie, /Path=\/; Max-Age=600; HttpOnly; SameSite=Lax; Secure$/);
});

/** What fetch does with a signal: the promise, or the body being read, rejects with its reason. */
const untilAborted = (signal: AbortSignal | null | undefined) => new Promise<never>((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)));

const endlessBody = (status: number) => async (signal: AbortSignal | null | undefined) =>
  new Response(new ReadableStream({ start: (body) => { untilAborted(signal).catch((reason) => body.error(reason)); } }), { status });

for (const [scenario, answer, logs] of [
  ["never answers", (signal: AbortSignal | null | undefined) => untilAborted(signal), /google_token_exchange_failed.*TimeoutError/],
  ["answers and never ends the body", endlessBody(200), /google_token_exchange_failed.*TimeoutError/],
  ["refuses and never ends the body", endlessBody(400), /google_token_exchange_failed.*"status":400/],
] as const) {
  // The timeout is only for the failure: without a deadline in the code, the callback would wait forever.
  test(`Auth: when Google ${scenario}, the sign-in gives up after 10 seconds with the ordinary error`, { timeout: 5_000 }, async (t) => {
    // Stands for the open connection: the timer of AbortSignal.timeout alone does not keep Node running.
    const connection = setInterval(() => {}, 1_000);
    t.after(() => clearInterval(connection));
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    const deadlines: number[] = [];
    t.mock.method(AbortSignal, "timeout", (ms: number) => { deadlines.push(ms); return realTimeout(20); });
    const logged = t.mock.method(console, "error", () => {});
    const { callback, sent } = await googleRoundTrip(answer);
    assert.deepEqual(deadlines, [10_000]);
    assert.equal(callback.status, 302);
    const login = new URL(callback.headers.get("location")!, SITE);
    assert.equal(login.pathname, "/auth/login");
    assert.equal(login.searchParams.get("erro"), "falhou");
    assert.equal(login.searchParams.get("return_to"), "/bank?page=2");
    assert.equal(sent.length, 1, "the code works only once: no second try");
    assert.ok(!setCookies(callback).some((value) => value.startsWith("__Host-banco_session=")));
    assert.ok(setCookies(callback).some((value) => value.startsWith("__Host-banco_oauth=;") && value.includes("Max-Age=0")));
    const log = JSON.stringify(logged.mock.calls.map((call) => call.arguments));
    assert.match(log, logs);
    assert.ok(!log.includes(env.GOOGLE_CLIENT_SECRET!));
  });
}

test("Auth: a valid callback exchanges the code with the verifier and creates a 30-day session", async () => {
  const { callback, sent } = await googleRoundTrip(Response.json({ id_token: idToken(validClaims) }));
  assert.equal(callback.status, 302);
  assert.equal(callback.headers.get("location"), "/bank?page=2");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://oauth2.googleapis.com/token");
  assert.equal(sent[0].body.get("grant_type"), "authorization_code");
  assert.equal(sent[0].body.get("redirect_uri"), `${SITE}/auth/google/callback`);
  assert.equal(sent[0].body.get("client_secret"), env.GOOGLE_CLIENT_SECRET);
  assert.match(sent[0].body.get("code_verifier")!, /^[A-Za-z0-9_-]{64}$/);
  const session = setCookies(callback).find((value) => value.startsWith("__Host-banco_session="))!;
  assert.match(session, new RegExp(`Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax; Secure$`));
  assert.ok(setCookies(callback).some((value) => value.startsWith("__Host-banco_oauth=;") && value.includes("Max-Age=0")));
  const cookie = `__Host-banco_session=${cookieValue(callback, "__Host-banco_session")}`;
  assert.equal(await sessionEmail(new Request(`${SITE}/`, { headers: { cookie } }), env, NOW), "dono@example.com");
});

test("Auth: the callback uses the global fetch without a foreign this (workerd throws Illegal invocation)", async () => {
  const start = await handleAuthRoute(new Request(`${SITE}/auth/google/start`), env, deps);
  const state = new URL(start!.headers.get("location")!).searchParams.get("state")!;
  const oauth = cookieValue(start!, "__Host-banco_oauth");
  const originalFetch = globalThis.fetch;
  let calls = 0;
  // Mirrors workerd: fetch invoked as a method of another object throws.
  globalThis.fetch = function (this: unknown) {
    if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
    calls++;
    return Promise.resolve(Response.json({ id_token: idToken(validClaims) }));
  } as typeof fetch;
  try {
    const callback = await handleAuthRoute(new Request(`${SITE}/auth/google/callback?code=abc&state=${state}`, {
      headers: { cookie: `__Host-banco_oauth=${oauth}` },
    }), env, { now: () => NOW });
    assert.equal(calls, 1);
    assert.equal(callback!.headers.get("location"), "/");
    assert.ok(setCookies(callback!).some((value) => value.startsWith("__Host-banco_session=") && !value.includes("Max-Age=0")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Auth: the callback refuses an unverified account, another account, a tampered state and a Google failure", async () => {
  const cases: Array<[string, Response | Error, boolean, string]> = [
    ["não verificado", Response.json({ id_token: idToken({ ...validClaims, email_verified: false }) }), false, "negado"],
    ["outra conta", Response.json({ id_token: idToken({ ...validClaims, email: "outra@example.com" }) }), false, "negado"],
    ["state adulterado", Response.json({ id_token: idToken(validClaims) }), true, "expirou"],
    ["erro HTTP do Google", new Response("{}", { status: 400 }), false, "falhou"],
    ["rede indisponível", new Error("offline"), false, "falhou"],
  ];
  for (const [label, response, tamper, error] of cases) {
    const { callback } = await googleRoundTrip(response, env, tamper);
    assert.equal(callback.status, 302, label);
    assert.match(callback.headers.get("location")!, new RegExp(`^/auth/login\\?.*erro=${error}`), label);
    assert.ok(!setCookies(callback).some((value) => value.startsWith("__Host-banco_session=") && !value.includes("Max-Age=0")), label);
  }
  const noCookie = await handleAuthRoute(new Request(`${SITE}/auth/google/callback?code=abc&state=x`), env, deps);
  assert.match(noCookie!.headers.get("location")!, /erro=expirou/);
});

test("Auth: the session stops being valid when ALLOWED_GOOGLE_EMAIL changes or the cookie has the wrong name", async () => {
  const cookie = await signedIn();
  assert.equal(await sessionEmail(new Request(`${SITE}/`, { headers: { cookie } }), env, NOW), "dono@example.com");
  assert.equal(await sessionEmail(new Request(`${SITE}/`, { headers: { cookie } }), { ...env, ALLOWED_GOOGLE_EMAIL: "nova@example.com" }, NOW), null);
  assert.equal(await sessionEmail(new Request(`${SITE}/`, { headers: { cookie } }), { ...env, SESSION_SECRET: "short" }, NOW), null);
  const httpName = cookie.replace("__Host-banco_session", "banco_session");
  assert.equal(await sessionEmail(new Request(`${SITE}/`, { headers: { cookie: httpName } }), env, NOW), null);
  assert.equal(await sessionEmail(new Request(`${SITE}/`, { headers: { cookie } }), env, NOW + (SESSION_MAX_AGE_SECONDS + 1) * 1000), null);
});

test("Auth: gate removes forged identity headers and injects only the verified e-mail", async () => {
  const seen: Request[] = [];
  const next = (request: Request) => { seen.push(request); return new Response("ok"); };
  const forged = { [USER_EMAIL_HEADER]: "dono@example.com", "oai-authenticated-user-email": "dono@example.com", "X-Banco-User-Id": "1" };

  const page = await gateRequest(new Request(`${SITE}/bank?page=2`, { headers: forged }), env, next, deps);
  assert.equal(page.status, 302);
  assert.equal(page.headers.get("location"), "/auth/login?return_to=%2Fbank%3Fpage%3D2");
  const api = await gateRequest(new Request(`${SITE}/api/meta`, { headers: forged }), env, next, deps);
  assert.equal(api.status, 401);
  const post = await gateRequest(new Request(`${SITE}/practice`, { method: "POST", headers: forged }), env, next, deps);
  assert.equal(post.status, 401);
  assert.equal(seen.length, 0);

  const ok = await gateRequest(new Request(`${SITE}/api/meta`, { headers: { ...forged, [USER_EMAIL_HEADER]: "intruso@example.com", cookie: await signedIn() } }), env, next, deps);
  assert.equal(ok.status, 200);
  assert.equal(seen[0].headers.get(USER_EMAIL_HEADER), "dono@example.com");
  assert.equal(seen[0].headers.get("oai-authenticated-user-email"), null);
  assert.equal(seen[0].headers.get("x-banco-user-id"), null);
});

test("Auth: simulated sign-in exists only on http loopback with LOCAL_MOCK_AUTH=1", async () => {
  const local = await handleAuthRoute(new Request("http://localhost:5173/auth/dev-login?return_to=/analytics"), localEnv, deps);
  assert.equal(local!.status, 302);
  assert.equal(local!.headers.get("location"), "/analytics");
  const cookie = setCookies(local!).find((value) => value.startsWith("banco_session="))!;
  assert.doesNotMatch(cookie, /Secure/);
  const value = `banco_session=${cookieValue(local!, "banco_session")}`;
  assert.equal(await sessionEmail(new Request("http://localhost:5173/", { headers: { cookie: value } }), localEnv, NOW), LOCAL_DEV_EMAIL);
  assert.equal(await sessionEmail(new Request("http://localhost:5173/", { headers: { cookie: value } }), env, NOW), null);

  for (const [url, authEnv] of [
    [`${SITE}/auth/dev-login`, localEnv],
    ["http://localhost:5173/auth/dev-login", env],
    ["https://localhost:5173/auth/dev-login", localEnv],
  ] as const) {
    assert.equal((await handleAuthRoute(new Request(url), authEnv, deps))!.status, 404, url);
  }
  // A forged local-dev session never works on the hosted Site, even with the flag.
  const forgedLocal = await signedIn(SITE, localEnv, LOCAL_DEV_EMAIL);
  assert.equal(await sessionEmail(new Request(`${SITE}/`, { headers: { cookie: forgedLocal } }), localEnv, NOW), null);
  // Plain http is refused outside loopback.
  assert.equal((await handleAuthRoute(new Request("http://banco-questoes.example.workers.dev/auth/login"), env, deps))!.status, 400);
});

test("Auth: logout requires a same-origin POST and deletes the cookie", async () => {
  assert.equal((await handleAuthRoute(new Request(`${SITE}/auth/logout`), env, deps))!.status, 405);
  assert.equal((await handleAuthRoute(new Request(`${SITE}/auth/logout`, { method: "POST", headers: { origin: "https://evil.example" } }), env, deps))!.status, 403);
  assert.equal((await handleAuthRoute(new Request(`${SITE}/auth/logout`, { method: "POST" }), env, deps))!.status, 403);
  const out = await handleAuthRoute(new Request(`${SITE}/auth/logout`, { method: "POST", headers: { origin: SITE } }), env, deps);
  assert.equal(out!.status, 303);
  assert.equal(out!.headers.get("location"), "/auth/login?saiu=1");
  assert.ok(setCookies(out!).some((value) => value.startsWith("__Host-banco_session=;") && value.includes("Max-Age=0")));
});

test("Auth: login page with a pt-BR preference, incomplete configuration fails closed and return_to is always relative", async () => {
  const page = await handleAuthRoute(new Request(`${SITE}/auth/login?erro=negado&return_to=/notebook`, { headers: { cookie: "locale=pt-BR" } }), env, deps);
  const html = await page!.text();
  assert.equal(page!.status, 200);
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /Entrar com Google/);
  assert.match(html, /href="\/auth\/google\/start\?return_to=%2Fnotebook"/);
  assert.match(html, /role="alert">Esta conta Google não tem acesso/);
  assert.doesNotMatch(html, /dev-login/);
  const signedInPage = await handleAuthRoute(new Request(`${SITE}/auth/login?return_to=/notebook`, { headers: { cookie: await signedIn() } }), env, deps);
  assert.equal(signedInPage!.headers.get("location"), "/notebook");
  const localPage = await (await handleAuthRoute(new Request("http://127.0.0.1:5173/auth/login"), localEnv, deps))!.text();
  assert.match(localPage, /href="\/auth\/dev-login"/);

  assert.equal((await handleAuthRoute(new Request(`${SITE}/auth/google/start`), { ...env, GOOGLE_CLIENT_SECRET: "" }, deps))!.status, 503);
  for (const [input, expected] of [
    ["/bank?x=1#y", "/bank?x=1#y"], ["/banco?x=1#y", "/bank?x=1#y"], ["/questoes/7/editar?a=1", "/questions/7/edit?a=1"], ["https://evil.example/", "/"], ["//evil.example", "/"], ["/\\evil.example", "/"], ["/.//evil.example", "/"], ["/%2e//evil.example", "/"], ["/x/..//evil.example/a", "/"],
    ["/auth/logout", "/"], ["", "/"], [null, "/"], ["banco", "/"],
  ] as const) assert.equal(safeReturnTo(input), expected, String(input));
});

test("Auth: English is the default for the login and /auth responses; ?lang changes the locale and writes the cookie", async () => {
  const page = await handleAuthRoute(new Request(`${SITE}/auth/login?erro=negado&return_to=/notebook`), env, deps);
  const html = await page!.text();
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Sign in · Question Bank<\/title>/);
  assert.match(html, /<h1>Question Bank<\/h1>/);
  assert.match(html, /Sign in with Google/);
  assert.match(html, /role="alert">This Google account does not have access to this question bank\./);
  assert.match(html, /href="\/auth\/login\?lang=pt-BR&amp;return_to=%2Fnotebook"/);
  const withoutSwitch = html.replace(/<a class="language"[^>]*>[^<]*<\/a>/, "");
  assert.doesNotMatch(withoutSwitch, /Entrar|Esta conta|Banco de Questões|lang="pt-BR"/);

  const switched = await handleAuthRoute(new Request(`${SITE}/auth/login?lang=pt-BR&return_to=/notebook`), env, deps);
  assert.match(await switched!.text(), /<html lang="pt-BR">[\s\S]*Entrar com Google/);
  assert.match(switched!.headers.get("set-cookie") ?? "", /^locale=pt-BR; Path=\/; Max-Age=31536000; SameSite=Lax; Secure$/);
  const back = await handleAuthRoute(new Request(`${SITE}/auth/login?lang=en`, { headers: { cookie: "locale=pt-BR" } }), env, deps);
  assert.match(await back!.text(), /<html lang="en">/);

  const next = () => new Response("ok");
  const expired = await gateRequest(new Request(`${SITE}/api/meta`), env, next, deps);
  assert.equal(expired.status, 401);
  assert.deepEqual(await expired.json(), { error: "Your session expired. Please sign in again." });
  const expiredPt = await gateRequest(new Request(`${SITE}/api/meta`, { headers: { cookie: "locale=pt-BR" } }), env, next, deps);
  assert.deepEqual(await expiredPt.json(), { error: "Sessão expirada. Entre novamente." });
  const logout = await handleAuthRoute(new Request(`${SITE}/auth/logout`), env, deps);
  assert.equal(logout!.status, 405);
  assert.equal(await logout!.text(), "Method not allowed.");
  assert.equal(await (await handleAuthRoute(new Request(`${SITE}/auth/inexistente`), env, deps))!.text(), "Not found.");
});

// ----------------------------------------------------------------- demo mode

async function startDemo(headers: Record<string, string> = { origin: SITE }, method = "POST") {
  return (await handleAuthRoute(new Request(`${SITE}/auth/demo`, { method, headers }), env, deps))!;
}

test("Demo: the login shows Try Demo (en) and Explorar modo demo (pt-BR) as POST /auth/demo", async () => {
  const page = (await handleAuthRoute(new Request(`${SITE}/auth/login`), env, deps))!;
  // "no-referrer" makes Chrome send Origin: null on same-origin form POSTs, which sameOrigin() rightly rejects.
  assert.equal(page.headers.get("referrer-policy"), "same-origin");
  const en = await page.text();
  assert.match(en, /<form method="post" action="\/auth\/demo" class="demo"><button type="submit" class="secondary">Try Demo<\/button><\/form>/);
  assert.match(en, /Your changes stay in this browser\./);
  assert.doesNotMatch(en, /read-only/i);
  const pt = await (await handleAuthRoute(new Request(`${SITE}/auth/login`, { headers: { cookie: "locale=pt-BR" } }), env, deps))!.text();
  assert.match(pt, /action="\/auth\/demo"[\s\S]*>Explorar modo demo<\/button>/);
});

test("Demo: POST /auth/demo creates a signed 2-hour demo session; GET and an invalid origin are refused", async () => {
  const response = await startDemo();
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/");
  const cookie = setCookies(response).find((value) => value.startsWith("__Host-banco_session="))!;
  assert.match(cookie, new RegExp(`Max-Age=${DEMO_SESSION_MAX_AGE_SECONDS}; HttpOnly; SameSite=Lax; Secure$`));
  const token = cookieValue(response, "__Host-banco_session");
  const payload = await verifyToken("session", token, env.SESSION_SECRET!, NOW);
  assert.equal(payload?.role, "demo");
  assert.equal(payload?.email, DEMO_SESSION_EMAIL);
  assert.equal(Number(payload?.exp) - Number(payload?.iat), 2 * 60 * 60);
  const session = `__Host-banco_session=${token}`;
  assert.deepEqual(await sessionIdentity(new Request(`${SITE}/`, { headers: { cookie: session } }), env, NOW), { email: DEMO_SESSION_EMAIL, role: "demo" });
  assert.equal(await sessionIdentity(new Request(`${SITE}/`, { headers: { cookie: session } }), env, NOW + (DEMO_SESSION_MAX_AGE_SECONDS + 1) * 1000), null, "expires after 2 hours");

  assert.equal((await startDemo({ origin: SITE }, "GET")).status, 405);
  assert.equal((await startDemo({ origin: "https://evil.example" })).status, 403);
  assert.equal((await startDemo({})).status, 403);
  assert.equal((await startDemo({ "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await startDemo({ "sec-fetch-site": "same-origin" })).status, 303);
  assert.equal((await handleAuthRoute(new Request(`${SITE}/auth/demo`, { method: "POST", headers: { origin: SITE } }), { ...env, SESSION_SECRET: "" }, deps))!.status, 503);
});

test("Demo: only legitimate demo tokens are valid; role and e-mail never become the owner", async () => {
  const secret = env.SESSION_SECRET!, iat = NOW / 1000;
  const cookieFor = async (payload: Record<string, unknown>) => `__Host-banco_session=${await signToken("session", payload, secret)}`;
  const identity = async (payload: Record<string, unknown>) => sessionIdentity(new Request(`${SITE}/`, { headers: { cookie: await cookieFor(payload) } }), env, NOW);
  assert.equal(await identity({ v: 1, role: "demo", email: DEMO_SESSION_EMAIL, iat, exp: iat + 3 * 3600 }), null, "lifetime above 2 hours");
  assert.equal(await identity({ v: 1, role: "demo", email: "dono@example.com", iat, exp: iat + 3600 }), null, "demo role with the owner e-mail");
  assert.equal(await identity({ v: 1, role: "admin", email: "dono@example.com", iat, exp: iat + 3600 }), null, "unknown role");
  assert.equal(await identity({ v: 1, email: DEMO_SESSION_EMAIL, iat, exp: iat + 3600 }), null, "demo e-mail without role");
  assert.deepEqual(await identity({ v: 1, email: "dono@example.com", iat, exp: iat + 3600 }), { email: "dono@example.com", role: "owner" }, "pre-role owner tokens stay valid");
  assert.deepEqual(await identity({ v: 1, role: "owner", email: "dono@example.com", iat, exp: iat + 3600 }), { email: "dono@example.com", role: "owner" });
  // Owner sessions created now carry the explicit role.
  const owner = await createSessionCookie(new URL(SITE), env, "dono@example.com", NOW);
  assert.equal((await verifyToken("session", owner.split(";")[0].split("=")[1], secret, NOW))?.role, "owner");
});

test("Demo: gate removes a forged role/e-mail and injects the demo or owner role from the cookie", async () => {
  const seen: Request[] = [];
  const next = (request: Request) => { seen.push(request); return new Response("ok"); };
  const forged = { [USER_EMAIL_HEADER]: "dono@example.com", [USER_ROLE_HEADER]: "owner", "x-banco-user-anything": "1" };
  const demoCookie = `__Host-banco_session=${cookieValue(await startDemo(), "__Host-banco_session")}`;
  assert.equal((await gateRequest(new Request(`${SITE}/api/questions`, { headers: { ...forged, cookie: demoCookie } }), env, next, deps)).status, 200);
  assert.equal(seen[0].headers.get(USER_EMAIL_HEADER), DEMO_SESSION_EMAIL);
  assert.equal(seen[0].headers.get(USER_ROLE_HEADER), "demo");
  assert.equal(seen[0].headers.get("x-banco-user-anything"), null);
  await gateRequest(new Request(`${SITE}/bank`, { headers: { [USER_ROLE_HEADER]: "demo", cookie: await signedIn() } }), env, next, deps);
  assert.equal(seen[1].headers.get(USER_ROLE_HEADER), "owner");
  // Without a session, a forged role header gets nothing.
  assert.equal((await gateRequest(new Request(`${SITE}/api/meta`, { headers: forged }), env, next, deps)).status, 401);
  assert.equal(seen.length, 2);
});

test("Demo: /auth/login does not skip the page for the visitor; logout ends the demo session", async () => {
  const demoCookie = `__Host-banco_session=${cookieValue(await startDemo(), "__Host-banco_session")}`;
  const login = await handleAuthRoute(new Request(`${SITE}/auth/login`, { headers: { cookie: demoCookie } }), env, deps);
  assert.equal(login!.status, 200, "a demo visitor can still sign in with Google");
  const out = await handleAuthRoute(new Request(`${SITE}/auth/logout`, { method: "POST", headers: { origin: SITE, cookie: demoCookie } }), env, deps);
  assert.equal(out!.status, 303);
  assert.equal(out!.headers.get("location"), "/auth/login?saiu=1");
  assert.ok(setCookies(out!).some((value) => value.startsWith("__Host-banco_session=;") && value.includes("Max-Age=0")));
});

test("Auth: the login follows the theme chosen in the app through the cookie and, without it, prefers-color-scheme", async () => {
  const render = async (cookie?: string) => (await handleAuthRoute(new Request(`${SITE}/auth/login`, cookie ? { headers: { cookie } } : {}), env, deps))!.text();
  const plain = await render();
  assert.match(plain, /<html lang="en">/);
  assert.match(plain, /@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme\]\)/);
  assert.match(plain, /--bg:#f7f6f2;/);
  assert.doesNotMatch(plain, /#345b88|#a5bce0/, "paleta antiga removida do login");
  assert.match(await render("theme=dark"), /<html lang="en" data-theme="dark">/);
  assert.match(await render("locale=pt-BR; theme=light"), /<html lang="pt-BR" data-theme="light">/);
  assert.match(await render("theme=%3Cscript%3E"), /<html lang="en">/, "valor desconhecido é ignorado");
});

test("Auth: outside /api/, a signed-in page request other than GET or HEAD gets 405 and never reaches the app", async () => {
  const seen: Request[] = [];
  const next = (request: Request) => { seen.push(request); return new Response("ok"); };
  const owner = await signedIn();
  const demo = `__Host-banco_session=${cookieValue(await startDemo(), "__Host-banco_session")}`;
  // The app has no Server Actions: a page write is only ever an attack on the RSC decoder.
  for (const cookie of [owner, demo]) {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      for (const path of ["/", "/practice", "/bank?page=2", "/_next/data"]) {
        const headers = { cookie, origin: SITE, "next-action": "0123456789abcdef", "content-type": "text/plain;charset=UTF-8" };
        const response = await gateRequest(new Request(`${SITE}${path}`, { method, headers, body: method === "OPTIONS" ? undefined : "[]" }), env, next, deps);
        assert.equal(response.status, 405, `${method} ${path}`);
        assert.equal(response.headers.get("allow"), "GET, HEAD");
        assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      }
    }
  }
  assert.equal(seen.length, 0, "the app is never called");
  const pt = await gateRequest(new Request(`${SITE}/`, { method: "POST", headers: { cookie: `${owner}; locale=pt-BR`, origin: SITE } }), env, next, deps);
  assert.equal(await pt.text(), "Método não permitido.");
  // Reads and API writes still go through.
  for (const [method, path] of [["GET", "/practice"], ["HEAD", "/"], ["POST", "/api/attempts"], ["DELETE", "/api/questions/1"]] as const)
    assert.equal((await gateRequest(new Request(`${SITE}${path}`, { method, headers: { cookie: demo, origin: SITE } }), env, next, deps)).status, 200, `${method} ${path}`);
  assert.equal(seen.length, 4);
});
