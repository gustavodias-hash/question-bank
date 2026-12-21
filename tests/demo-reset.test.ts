import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { after } from "node:test";
import { act, createElement as h } from "react";
import { installShellDom } from "./helpers/shell-dom.ts";
import { createUiLoader } from "./helpers/ui-module.ts";

const env = installShellDom(), storage = env.window.sessionStorage;
after(() => env.cleanup());

test("Demo: Reset demo also forgets where the importer stopped, because the reset reuses the import IDs", async () => {
  let resets = 0, fail = true;
  const load = createUiLoader({
    "@/lib/demo/client": { installDemoInterceptor: () => {}, createDemoClient: () => ({ reset: async () => { resets++; if (fail) throw new Error("storage unavailable"); } }) },
  }, { locale: "en" });
  const { DemoResetButton } = load<typeof import("../components/demo/demo-runtime.tsx")>("components/demo/demo-runtime.tsx");
  const { createRoot } = createRequire(import.meta.url)("react-dom/client") as typeof import("react-dom/client");
  const root = createRoot(env.document.querySelector("#test-root")!);
  const click = (selector: string) => act(async () => {
    env.document.querySelector<HTMLElement>(selector)!.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  const keys = () => Array.from({ length: storage.length }, (_, index) => storage.key(index)).sort();
  for (const id of [1, 2, 3]) storage.setItem(`import-selection:${id}`, JSON.stringify({ stage: "conclusion" }));
  storage.setItem("unrelated", "kept");

  await act(async () => root.render(h(DemoResetButton)));
  await click("[data-demo-reset]");
  await click("[data-demo-reset-confirm]");
  assert.equal(resets, 1);
  assert.equal(keys().length, 4, "a failed reset keeps the workspace, so it keeps this too");
  fail = false;
  await click("[data-demo-reset-confirm]");
  assert.equal(resets, 2);
  assert.deepEqual(keys(), ["unrelated"]);
  await act(async () => {
    root.unmount();
    // The dialog returns the focus in a timer; let it run before the DOM is removed.
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
});
