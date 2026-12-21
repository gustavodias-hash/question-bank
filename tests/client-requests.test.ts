import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test, { after, afterEach } from "node:test";
import { act, createElement as h, type ComponentType } from "react";
import type { Root } from "react-dom/client";

import { installShellDom } from "./helpers/shell-dom.ts";
import { createUiLoader } from "./helpers/ui-module.ts";
import type { ReviewItem } from "../lib/types.ts";

// How the pages talk to the API: one request per pause in typing, late answers ignored,
// predictable changes shown at once and undone when the server refuses.
const env = installShellDom();
// Radix Select looks these up on the global object.
const extra = ["HTMLFormElement", "HTMLOptionElement", "HTMLSelectElement", "Option"];
for (const key of extra) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: Reflect.get(env.window, key) });
const { createRoot } = createRequire(import.meta.url)("react-dom/client") as typeof import("react-dom/client");
const messages: string[] = [];
const load = createUiLoader({
  "next/navigation": { usePathname: () => "/", useSearchParams: () => new URLSearchParams() },
  sonner: { toast: { success: (text: string) => messages.push(`ok: ${text}`), error: (text: string) => messages.push(`error: ${text}`) } },
}, { locale: "en" });
const originalFetch = globalThis.fetch;
let root: Root | undefined;
type Call = { url: string; init: RequestInit; answer: (body: unknown, status?: number) => Promise<void> };

const wait = (ms = 20) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
async function mount(Component: ComponentType) {
  const calls: Call[] = [];
  globalThis.fetch = ((url: string, init: RequestInit = {}) => new Promise<Response>((resolve, reject) => {
    if (url.startsWith("/api/meta")) { resolve(Response.json({ disciplines: [], topics: [] })); return; }
    init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    calls.push({ url, init, answer: async (body, status = 200) => { resolve(Response.json(body, { status })); await wait(); } });
  })) as typeof fetch;
  root = createRoot(env.document.querySelector("#test-root")!);
  await act(async () => { root!.render(h(Component)); });
  await wait();
  return calls;
}
async function type(selector: string, value: string) {
  await act(async () => {
    const input = env.document.querySelector<HTMLInputElement>(selector)!;
    Object.getOwnPropertyDescriptor(env.window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new env.window.Event("input", { bubbles: true }));
  });
}
const buttons = (text: string) => [...env.document.querySelectorAll<HTMLButtonElement>("button")].filter((button) => button.textContent?.includes(text));
const item = (id: number): ReviewItem => ({ id, disciplineId: 1, disciplineName: "Physics", sourceType: "Manual", status: "Ativa", attemptCount: 1, errorCount: 1, doubtCount: 0, guessCount: 0, manualMarked: id === 1, secureStreak: 0, reviewStatus: "Em revisão", priorityScore: 50, priorityLevel: "Média", topicMasteryPercent: 0 } as ReviewItem);

afterEach(async () => { await act(async () => { root?.unmount(); root = undefined; }); globalThis.fetch = originalFetch; messages.length = 0; });
after(() => { for (const key of extra) Reflect.deleteProperty(globalThis, key); env.cleanup(); });

const { ErrorNotebook } = load<typeof import("../components/notebook/error-notebook")>("components/notebook/error-notebook.tsx");

test("Notebook: loads at once, then sends one request per pause in typing and cancels the previous one", async () => {
  const calls = await mount(ErrorNotebook);
  assert.equal(calls.length, 1, "the first load does not wait");
  for (const text of ["c", "ce", "ces"]) await type('input[aria-label="Exam board"]', text);
  await wait(100);
  assert.equal(calls.length, 1, "nothing is sent while typing");
  assert.equal(calls[0].init.signal?.aborted, true);
  await wait(260);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /board=ces(&|$)/);
});

test("Notebook: draws 50 rows at a time", async () => {
  const calls = await mount(ErrorNotebook);
  await calls[0].answer({ items: Array.from({ length: 120 }, (_, index) => item(index + 1)), total: 120 });
  const rows = () => [...env.document.querySelectorAll("tbody tr")];
  assert.equal(rows().length, 50);
  assert.match(env.document.body.textContent!, /Page 1 of 3/);
  await act(async () => buttons("Next")[0].click());
  await act(async () => buttons("Next")[0].click());
  assert.equal(rows().length, 20);
  assert.match(rows()[0].textContent!, /#101/);
  assert.equal(buttons("Next")[0].disabled, true);
});

test("Notebook: removing the mark shows at once and comes back when the server refuses", async () => {
  const calls = await mount(ErrorNotebook);
  await calls[0].answer({ items: [item(1)], total: 1 });
  assert.equal(buttons("Unflag").length, 1);
  await act(async () => buttons("Unflag")[0].click());
  assert.equal(buttons("Unflag").length, 0, "gone before the answer");
  await calls[1].answer({ error: "Refused" }, 500);
  assert.equal(buttons("Unflag").length, 1);
  assert.deepEqual(messages, ["error: Refused"]);
});

test("Images: a new order shows at once and goes back when the server refuses", async () => {
  const { MediaEditor } = load<typeof import("../components/shared/media-editor")>("components/shared/media-editor.tsx");
  const images = [1, 2].map((id) => ({ id, originalName: `${id}.png`, mimeType: "image/png", sizeBytes: 1, sortOrder: id, altText: `figure ${id}` }));
  const calls = await mount(() => h(MediaEditor, { owner: "question", id: 7, initialImages: images }));
  const order = () => [...env.document.querySelectorAll<HTMLImageElement>("img")].map((image) => image.alt);
  assert.deepEqual(order(), ["figure 1", "figure 2"]);
  const before = calls.length;
  await act(async () => env.document.querySelector<HTMLButtonElement>('button[aria-label="Move image down"]')!.click());
  assert.deepEqual(order(), ["figure 2", "figure 1"]);
  assert.equal(calls[before].url, "/api/media/order");
  await calls[before].answer({ error: "x" }, 500);
  assert.deepEqual(order(), ["figure 1", "figure 2"]);
});

test("Heavy libraries load only on the page that uses them", () => {
  assert.doesNotMatch(readFileSync("components/analytics/statistics-dashboard.tsx", "utf8"), /from "(?:recharts|@\/components\/ui\/chart|@\/components\/analytics\/timeline-chart)"/);
  assert.match(readFileSync("components/analytics/statistics-dashboard.tsx", "utf8"), /import\("@\/components\/analytics\/timeline-chart"\)/);
});
