import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { act, createElement as h, type ComponentType } from "react";
import type { Root } from "react-dom/client";

import { createDemoClient } from "../../lib/demo/client.ts";
import type { DemoState } from "../../lib/demo/state.ts";
import { createMemoryStorage } from "../../lib/demo/storage.ts";
import { installShellDom } from "./shell-dom.ts";
import { settle } from "./settle.ts";
import { createUiLoader } from "./ui-module.ts";

// Mounts a real page over the local workspace (same contracts as the real API), with the real
// interface language: the cookie, the I18nProvider and the EN / PT switch of the sidebar.
export type PageLocale = "en" | "pt-BR";
export const pageEnv = installShellDom();
const extra = ["sessionStorage", "HTMLFormElement", "HTMLOptionElement", "HTMLSelectElement", "Option", "HTMLButtonElement", "HTMLTextAreaElement"];
for (const key of extra) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: Reflect.get(pageEnv.window, key) });
const { createRoot } = createRequire(import.meta.url)("react-dom/client") as typeof import("react-dom/client");
let params = new URLSearchParams();
const load = createUiLoader({
  "./simulations.css": {}, "./statistics.css": {}, "./history.css": {}, "./question-bank.css": {}, "./question-form.css": {},
  "./question-importer.css": {}, "./classification-review.css": {}, "./settings.css": {}, "./dashboard.css": {},
  "next/navigation": { usePathname: () => "/", useSearchParams: () => params, useRouter: () => ({ push() {}, replace() {} }) },
  "next-themes": { useTheme: () => ({ theme: "light", setTheme() {} }) },
  sonner: { toast: { success() {}, error() {}, info() {}, warning() {} } },
}, { locale: "native" });
const { I18nProvider } = load<typeof import("../../components/providers/i18n-provider")>("components/providers/i18n-provider.tsx");
const { DemoModeContext } = load<typeof import("../../components/demo/demo-mode-context")>("components/demo/demo-mode-context.tsx");
const { LanguageToggle } = load<typeof import("../../components/shell/language-toggle")>("components/shell/language-toggle.tsx");
const { invalidateMeta } = load<typeof import("../../lib/client-meta")>("lib/client-meta.ts");

export const pages = {
  practice: () => load<typeof import("../../components/practice/question-solver")>("components/practice/question-solver.tsx").QuestionSolver,
  mockExams: () => load<typeof import("../../components/mock-exams/simulation-builder")>("components/mock-exams/simulation-builder.tsx").SimulationBuilder,
  bank: () => load<typeof import("../../components/bank/question-bank")>("components/bank/question-bank.tsx").QuestionBank,
  notebook: () => load<typeof import("../../components/notebook/error-notebook")>("components/notebook/error-notebook.tsx").ErrorNotebook,
  review: () => load<typeof import("../../components/review/recommended-review")>("components/review/recommended-review.tsx").RecommendedReview,
  form: () => load<typeof import("../../components/questions/question-form")>("components/questions/question-form.tsx").QuestionForm,
  importer: () => load<typeof import("../../components/import/question-importer")>("components/import/question-importer.tsx").QuestionImporter,
  dashboard: () => load<typeof import("../../components/dashboard/dashboard")>("components/dashboard/dashboard.tsx").Dashboard,
  analytics: () => load<typeof import("../../components/analytics/statistics-dashboard")>("components/analytics/statistics-dashboard.tsx").StatisticsDashboard,
  classify: () => load<typeof import("../../components/classify/classification-review")>("components/classify/classification-review.tsx").ClassificationReview,
  settings: () => load<typeof import("../../components/settings/settings-panel")>("components/settings/settings-panel.tsx").SettingsPanel,
  mockExam: () => { const { SimulationRunner } = load<typeof import("../../components/mock-exams/simulation-runner")>("components/mock-exams/simulation-runner.tsx"); return () => h(SimulationRunner, { simulationId: 1 }); },
  history: () => load<typeof import("../../components/history/history-table")>("components/history/history-table.tsx").HistoryTable,
} satisfies Record<string, () => ComponentType<{ editId?: number }>>;
export type PageName = keyof typeof pages;

const originalFetch = globalThis.fetch;
let root: Root | undefined;
export const doc = pageEnv.document;

const idle = () => !doc.querySelector('[data-slot="skeleton"], [aria-busy="true"], .qf-loading, .import-loading');
export async function closePage() {
  if (root) await act(async () => { root!.unmount(); root = undefined; });
  invalidateMeta();
  globalThis.fetch = originalFetch;
  pageEnv.window.localStorage.clear();
  pageEnv.window.sessionStorage.clear();
}
export function closePages() {
  for (const key of extra) Reflect.deleteProperty(globalThis, key);
  pageEnv.cleanup();
}

export async function mountPage(name: PageName, { locale = "en", state, query = "", demo = true, editId }: { locale?: PageLocale; state?: DemoState; query?: string; demo?: boolean; editId?: number } = {}) {
  await closePage();
  params = new URLSearchParams(query);
  doc.cookie = `locale=${locale}; Path=/`;
  const storage = createMemoryStorage();
  if (state) await storage.saveState(state);
  const client = createDemoClient({ storage });
  const requests: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
  let pending = 0;
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    requests.push({ url, method: init.method ?? "GET", body: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    pending += 1;
    try {
      const response = await client.handle(new Request(`https://bank.test${url}`, { method: init.method, headers: init.headers, body: init.body }));
      if (init.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      return response;
    } finally { pending -= 1; }
  }) as typeof fetch;
  const settled = async () => {
    let quiet = 0;
    // Quiet for two turns: an answer may start the next request.
    await settle(() => { quiet = pending === 0 && idle() ? quiet + 1 : 0; return quiet > 2; }, 5000);
  };
  root = createRoot(doc.querySelector("#test-root")!);
  const Page: ComponentType<{ editId?: number }> = pages[name]();
  await act(async () => {
    root!.render(h(I18nProvider, { initialLocale: locale, children: h(DemoModeContext.Provider, { value: demo }, h(LanguageToggle), h("main", null, h(Page, { editId }))) }));
  });
  await settled();
  const act_ = async (change: () => void) => { await act(async () => { change(); }); await settled(); };
  const all = <T extends HTMLElement>(selector: string) => [...doc.querySelectorAll<T>(selector)];
  const label = (text: string, selector: string) => { const node = all(selector).find((entry) => entry.textContent?.trim() === text); assert.ok(node, `${selector} "${text}"`); return node; };
  return {
    requests, client, storage, settled, all,
    urls: (path: string) => requests.map((request) => request.url).filter((url) => url.startsWith(path)),
    text: () => doc.querySelector("main")!.textContent ?? "",
    /** Options of the language filter ("*" marks the chosen one); null when it is not on the page. */
    filter: () => {
      const group = doc.querySelector("[data-question-language-filter]");
      return group && [...group.querySelectorAll("label")].map((entry) => `${entry.textContent}${entry.querySelector("input")!.checked ? "*" : ""}`);
    },
    choose: (text: string) => act_(() => label(text, "[data-question-language-filter] label").querySelector("input")!.click()),
    click: (text: string, selector = "button") => act_(() => label(text, selector).click()),
    act: act_,
    type: (selector: string, value: string) => act_(() => {
      const node = doc.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
      Object.getOwnPropertyDescriptor(node.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(node, value);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }),
    /** Opens a select and picks the option with this text. */
    pick: async (selector: string, text: string) => {
      const press = (node: Element, key: string) => act_(() => { node.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
      await press(doc.querySelector(selector)!, "ArrowDown");
      await press(label(text, '[role="option"]'), "Enter");
    },
    switchTo: (next: PageLocale) => act_(() => doc.querySelector<HTMLElement>(`.shell-language-option[lang="${next}"]`)!.click()),
  };
}
