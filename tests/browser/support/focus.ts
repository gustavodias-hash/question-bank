import { expect, type Locator, type Page } from "@playwright/test";

/** Where the focus is, for the failure message; "" when it is in a good place. */
function focusProblem(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "the focus is on <body>";
    const label = `<${el.tagName.toLowerCase()}> "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 60)}"`;
    const dialogs = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")];
    if (dialogs.length && !dialogs.some((dialog) => dialog.contains(el))) return `${label} is behind the open dialog`;
    // WCAG 2.4.11: some part of the focused element is on top. A large target counts by its visible part.
    const box = el.getBoundingClientRect();
    const left = Math.max(box.left, 0), top = Math.max(box.top, 0);
    const width = Math.min(box.right, innerWidth) - left, height = Math.min(box.bottom, innerHeight) - top;
    if (width <= 0 || height <= 0) return `${label} is outside the screen`;
    const onTop = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].some(([x, y]) => {
      const hit = document.elementFromPoint(left + width * x, top + height * y);
      return hit !== null && (el.contains(hit) || (el instanceof HTMLInputElement && el.labels?.[0]?.contains(hit) === true));
    });
    return onTop ? "" : `${label} is covered`;
  });
}

/** The focus is somewhere useful: not on <body>, not behind a dialog, on screen and not covered. */
export async function expectUsefulFocus(page: Page) {
  // Chrome drops the focus of a disabled or removed element only on the next frames.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect.poll(() => focusProblem(page), { message: "keyboard focus" }).toBe("");
}

/** Moves the focus to a control and presses a key on it, as a keyboard user does. Never a click. */
export async function pressOn(target: Locator, key = "Enter") {
  await expect(target).toBeEnabled();
  await target.focus();
  await expect(target).toBeFocused();
  await target.page().keyboard.press(key);
}

/** The skip link slides in and a page scrolls: gives the control some frames to arrive. */
async function settledFocusProblem(page: Page) {
  let problem = await focusProblem(page);
  for (let frame = 0; problem && frame < 60; frame++) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    problem = await focusProblem(page);
  }
  return problem;
}

type Stop = { role: string; name: string; problem: string; ring: boolean; html: string };

/**
 * Presses Tab from the top of the page until the focus leaves it, and reads each stop: the name
 * that Chromium gives to assistive technology, whether it is visible, and whether an outline or
 * a shadow shows up with the focus (on the control, or on the label around a hidden input).
 */
export async function tabThrough(page: Page): Promise<Stop[]> {
  const client = await page.context().newCDPSession(page);
  const stops: Stop[] = [];
  await page.evaluate(() => {
    const look = (el: Element) => {
      const chain: Element[] = [];
      for (let node: Element | null = el; node && chain.length < 4; node = node.parentElement) chain.push(node);
      return chain.map((node) => { const style = getComputedStyle(node); return `${style.outlineStyle === "none" ? "" : `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`}|${style.boxShadow}`; });
    };
    Object.assign(window, { focusLook: look, lastStop: null });
  });
  for (let count = 0; count < 600; count++) {
    await page.keyboard.press("Tab");
    // The ring is what the previous stop lost when the focus moved on.
    const { done, previousRing } = await page.evaluate(() => {
      const state = window as unknown as { focusLook(el: Element): string[]; lastStop: { el: Element; focused: string[] } | null };
      const previousRing = state.lastStop ? state.focusLook(state.lastStop.el).join() !== state.lastStop.focused.join() : true;
      const el = document.activeElement;
      const done = !el || el === document.body;
      state.lastStop = done ? null : { el: el!, focused: state.focusLook(el!) };
      return { done, previousRing };
    });
    if (stops.length) stops[stops.length - 1].ring = previousRing;
    if (done) break;
    const { result } = await client.send("Runtime.evaluate", { expression: "document.activeElement" });
    const { nodes } = await client.send("Accessibility.getPartialAXTree", { objectId: result.objectId, fetchRelatives: false });
    stops.push({
      role: String(nodes[0]?.role?.value ?? ""), name: String(nodes[0]?.name?.value ?? "").trim(),
      problem: await settledFocusProblem(page), ring: true, html: await page.evaluate(() => document.activeElement!.outerHTML.slice(0, 160)),
    });
  }
  await client.detach();
  return stops;
}
