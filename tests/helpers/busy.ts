import assert from "node:assert/strict";

/**
 * A button whose action is running (`busy` in components/ui/button.tsx): announced as unavailable,
 * still able to hold the focus, and a click on it does nothing, not even submit the form.
 */
export function assertBusy(button: HTMLButtonElement) {
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.equal(button.disabled, false, "disabled would drop the keyboard focus");
  const click = new window.MouseEvent("click", { bubbles: true, cancelable: true });
  assert.equal(button.dispatchEvent(click), false, "the click must be ignored");
}
