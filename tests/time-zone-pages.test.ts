import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";
import { closePage, closePages, mountPage } from "./helpers/page-dom.ts";

// 3 November 2026, 23:30 in New York, when it is already 4 November in UTC and in São Paulo.
const NOW = Date.UTC(2026, 10, 4, 4, 30);
const original = process.env.TZ;
afterEach(async () => { await closePage(); if (original === undefined) delete process.env.TZ; else process.env.TZ = original; });
after(closePages);

test("Time zone: every page that counts days sends the one of the browser", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  process.env.TZ = "America/New_York";
  for (const [name, path] of [["dashboard", "/api/dashboard?"], ["analytics", "/api/statistics?"]] as const) {
    const page = await mountPage(name);
    assert.equal(new URLSearchParams(page.urls(path)[0].split("?")[1]).get("timeZone"), "America/New_York", name);
  }
});

test("Time zone: the periods of the notebook are days of the browser, not of UTC", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  process.env.TZ = "America/New_York";
  const page = await mountPage("notebook");
  for (const [label, from] of [["Today", "2026-11-03"], ["7 days", "2026-10-28"], ["30 days", "2026-10-05"]]) {
    await page.pick('[aria-label="Period"]', label);
    const sent = new URLSearchParams(page.urls("/api/review?").at(-1)!.split("?")[1]);
    assert.deepEqual([sent.get("from"), sent.get("to"), sent.get("timeZone")], [from, "2026-11-03", "America/New_York"], label);
  }
});

test("Time zone: the pages say that the days and the times are of the person, in both languages", async () => {
  for (const [locale, own] of [["en", "in your time zone"], ["pt-BR", "no seu fuso horário"]] as const) {
    for (const name of ["analytics", "history"] as const) {
      const text = (await mountPage(name, { locale })).text();
      assert.ok(text.includes(own), `${name}, ${locale}`);
      assert.doesNotMatch(text, /Brasília/, `${name}, ${locale}`);
    }
  }
});
