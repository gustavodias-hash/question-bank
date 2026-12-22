import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { after, afterEach } from "node:test";
import { act, createElement as h, type ComponentType } from "react";
import type { Root } from "react-dom/client";

import { runWorkspace } from "../lib/demo/workspace.ts";
import { createDemoState, type DemoState } from "../lib/demo/state.ts";
import { installShellDom } from "./helpers/shell-dom.ts";
import { settle } from "./helpers/settle.ts";
import { createUiLoader } from "./helpers/ui-module.ts";

// A bank without any question: every study page says what to do and leads to import or create one.
// The API is the local workspace, which has the same contracts as the real one.
const env = installShellDom();
const extra = ["HTMLFormElement", "HTMLOptionElement", "HTMLSelectElement", "Option"];
for (const key of extra) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: Reflect.get(env.window, key) });
const { createRoot } = createRequire(import.meta.url)("react-dom/client") as typeof import("react-dom/client");
const load = createUiLoader({
  "./simulations.css": {}, "./statistics.css": {}, "./history.css": {}, "./question-bank.css": {},
  "next/navigation": { usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {} }) },
  sonner: { toast: { success() {}, error() {}, info() {}, warning() {} } },
}, { locale: "en" });
const originalFetch = globalThis.fetch;
let root: Root | undefined;
let requests: string[] = [];

/** The catalog stays, as in a bank whose questions were all deleted. */
function withoutQuestions(): DemoState {
  return { ...createDemoState(), questions: [], attempts: [], simulations: [], reviewMarks: [], media: [], baseTexts: [], imports: [], candidates: [] };
}
/** Questions registered, nothing answered yet. */
function withoutAnswers(): DemoState {
  return { ...createDemoState(), attempts: [], simulations: [], reviewMarks: [] };
}

async function mount(Component: ComponentType, state: DemoState, countFails = false) {
  requests = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    requests.push(url);
    if (countFails && url === "/api/questions?count=1") return Response.json({ error: "Unavailable" }, { status: 503 });
    const { status, body } = await runWorkspace({ state, nowMs: Date.now() }, new Request(`https://bank.test${url}`, { method: init.method }));
    return Response.json(body, { status });
  }) as typeof fetch;
  root = createRoot(env.document.querySelector("#test-root")!);
  await act(async () => { root!.render(h(Component)); });
  await settle(() => !env.document.querySelector('[role="status"], [data-slot="skeleton"], [aria-busy="true"]') && requests.length > 0);
}
const links = () => [...env.document.querySelectorAll("[data-empty-bank] a")].map((link) => link.getAttribute("href"));
const text = () => env.document.body.textContent ?? "";

afterEach(async () => { await act(async () => { root?.unmount(); root = undefined; }); globalThis.fetch = originalFetch; });
after(() => { for (const key of extra) Reflect.deleteProperty(globalThis, key); env.cleanup(); });

const pages: Array<[name: string, component: () => ComponentType, withQuestions: RegExp]> = [
  ["History", () => load<typeof import("../components/history/history-table")>("components/history/history-table.tsx").HistoryTable, /Answer questions to start your history/],
  ["Analytics", () => load<typeof import("../components/analytics/statistics-dashboard")>("components/analytics/statistics-dashboard.tsx").StatisticsDashboard, /No attempts counted in this scope/],
  ["Notebook", () => load<typeof import("../components/notebook/error-notebook")>("components/notebook/error-notebook.tsx").ErrorNotebook, /No questions in this scope/],
  ["Review", () => load<typeof import("../components/review/recommended-review")>("components/review/recommended-review.tsx").RecommendedReview, /No pending reviews/],
  ["Mock exams", () => load<typeof import("../components/mock-exams/simulation-builder")>("components/mock-exams/simulation-builder.tsx").SimulationBuilder, /No mock exams yet/],
  ["Mock exam history", () => load<typeof import("../components/mock-exams/simulation-history")>("components/mock-exams/simulation-history.tsx").SimulationHistory, /No saved mock exams/],
];

for (const [name, component, withQuestions] of pages) {
  test(`${name}: without questions it leads to import or create; with questions it keeps its own text`, async () => {
    await mount(component(), withoutQuestions());
    assert.match(text(), /Your bank has no questions yet/);
    assert.deepEqual(links(), ["/import", "/questions/new"]);
    assert.doesNotMatch(text(), withQuestions);
    assert.equal(requests.filter((url) => url === "/api/questions?count=1").length, 1, "one count, only because the page is empty");
    for (const countFails of [false, true]) {
      await act(async () => { root!.unmount(); });
      await mount(component(), withoutAnswers(), countFails);
      assert.match(text(), withQuestions);
      assert.deepEqual(links(), []);
    }
  });
}

test("Bank: no question at all leads to import or create, without another request", async () => {
  await mount(load<typeof import("../components/bank/question-bank")>("components/bank/question-bank.tsx").QuestionBank, withoutQuestions());
  assert.match(text(), /Your bank has no questions yet/);
  assert.deepEqual(links(), ["/import", "/questions/new"]);
  assert.ok(!requests.includes("/api/questions?count=1"));
});

test("Practice: no question at all replaces the setup, with the count the page already makes; a search without results does not", async () => {
  const { QuestionSolver } = load<typeof import("../components/practice/question-solver")>("components/practice/question-solver.tsx");
  const counts = () => requests.filter((url) => new URL(url, "https://bank.test").searchParams.get("count") === "1");
  const setup = () => env.document.querySelectorAll(".solver-configuration, .solver-start-bar").length;
  await mount(QuestionSolver, withoutQuestions());
  assert.match(text(), /Your bank has no questions yet/);
  assert.deepEqual(links(), ["/import", "/questions/new"]);
  assert.equal(setup(), 0);
  assert.equal(counts().length, 1, "no request besides the page's own count");
  await act(async () => { root!.unmount(); });

  await mount(QuestionSolver, withoutAnswers());
  assert.match(text(), /[1-9]\d* questions available/);
  assert.deepEqual(links(), []);
  const search = env.document.querySelector<HTMLInputElement>("#solver-question-search")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(env.window.HTMLInputElement.prototype, "value")!.set!.call(search, "zzzz");
    search.dispatchEvent(new env.window.Event("input", { bubbles: true }));
  });
  await settle(() => /0 questions available for the search/.test(text()));
  assert.match(text(), /0 questions available for the search/);
  assert.equal(setup(), 2, "the search stays on the screen to be changed");
  assert.deepEqual(links(), []);
});

test("Dashboard: without questions it leads to import or create", async () => {
  await mount(load<typeof import("../components/dashboard/dashboard")>("components/dashboard/dashboard.tsx").Dashboard, withoutQuestions());
  assert.match(text(), /No active questions in the bank/);
  for (const href of ["/import", "/questions/new"]) assert.ok(env.document.querySelector(`.dashboard-period-note a[href="${href}"]`), href);
});
