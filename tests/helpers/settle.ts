import { act } from "react";

// Radix moves the focus in a setTimeout(0): back to the trigger when a dialog, sheet or
// select closes, and to the next item on an arrow key. On a busy machine that timer can
// run after the assertion, so wait for it (inside act) instead of asserting at once.
// performance.now() is used because some suites replace Date.now with a fake clock.
export async function settle(done: () => boolean, timeoutMs = 2000): Promise<void> {
  const until = performance.now() + timeoutMs;
  while (!done() && performance.now() < until) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
  }
}

export const focusReturnsTo = (node: Element) => settle(() => node.ownerDocument.activeElement === node);
