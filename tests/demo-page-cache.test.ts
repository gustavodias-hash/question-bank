import assert from "node:assert/strict";
import test from "node:test";
import { gateRequest, createDemoSessionCookie, createSessionCookie, type AuthEnv } from "../site/auth.ts";
import { createDemoPageCache } from "../site/demo-page-cache.ts";

const SITE = "https://banco-questoes.example.workers.dev";
const env: AuthEnv = { SESSION_SECRET: "s".repeat(48), ALLOWED_GOOGLE_EMAIL: "dono@example.com" };
const demo = (await createDemoSessionCookie(new URL(SITE), env, Date.now())).split(";")[0];
const owner = (await createSessionCookie(new URL(SITE), env, "dono@example.com", Date.now())).split(";")[0];

function site() {
  const rendered: Request[] = [], cached = createDemoPageCache();
  const render = (request: Request) => {
    rendered.push(request);
    const nonce = request.headers.get("x-nonce");
    return new Response(`<html>${new URL(request.url).pathname} ${request.headers.get("cookie")}<script nonce="${nonce}">a</script><script nonce="${nonce}">b</script></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  };
  const visit = (path: string, cookie: string, headers: Record<string, string> = {}, method = "GET") => gateRequest(new Request(`${SITE}${path}`, { method, headers: { cookie, ...headers } }), env, (gated) => cached(gated, render));
  return { rendered, visit };
}

test("Demo pages: rendered once per language, with a new nonce in every answer", async () => {
  const { rendered, visit } = site();
  const nonces = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const response = await visit("/practice", demo), html = await response.text();
    const nonce = /'nonce-([^']+)'/.exec(response.headers.get("content-security-policy")!)![1];
    assert.equal(html.split(`nonce="${nonce}"`).length, 3, "both scripts carry the nonce of this answer");
    assert.equal(response.headers.get("cache-control"), "no-store", "browsers and proxies still store nothing");
    nonces.add(nonce);
  }
  assert.equal(nonces.size, 3);
  assert.equal(rendered.length, 1);
  assert.match(await (await visit("/practice", `${demo}; locale=pt-BR`)).text(), /locale=pt-BR/);
  assert.equal(rendered.length, 2);
});

test("Demo pages: nothing of the visitor reaches what is stored", async () => {
  const { rendered, visit } = site();
  const html = await (await visit("/bank", `${demo}; other=private`, { "cf-connecting-ip": "203.0.113.7", "user-agent": "Someone" })).text();
  assert.doesNotMatch(html, /private|banco_session/);
  assert.deepEqual([...rendered[0].headers.keys()].sort(), ["accept", "content-security-policy", "cookie", "x-banco-user-email", "x-banco-user-role", "x-nonce"]);
  assert.equal(rendered[0].headers.get("cookie"), "locale=en");
});

test("Demo pages: the owner never reads from the store nor writes to it", async () => {
  const { rendered, visit } = site();
  await visit("/bank", demo);
  for (let i = 0; i < 2; i++) assert.match(await (await visit("/bank", owner)).text(), /banco_session/, "the original request, rendered again");
  assert.equal(rendered.length, 3);
  assert.doesNotMatch(await (await visit("/bank", demo)).text(), /banco_session/);
  assert.equal(rendered.length, 3);
});

test("Demo pages: parameters, client navigation, other methods and unknown pages always render", async () => {
  const { rendered, visit } = site();
  for (let i = 0; i < 2; i++) {
    await visit("/practice?quantity=20", demo);
    await visit("/practice", demo, { rsc: "1" });
    await visit("/practice", demo, { "next-router-prefetch": "1" });
    await visit("/practice", demo, {}, "HEAD");
    await visit("/mock-exams/1", demo);
    await visit("/nowhere", demo);
    await visit("/api/meta", demo);
  }
  assert.equal(rendered.length, 14);
});
