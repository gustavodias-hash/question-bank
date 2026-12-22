"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * For actions that remove or disable the control that had the focus: the browser would drop it on
 * <body>, and the keyboard would start over from the top. Call the returned function with what to
 * focus; it runs once the page has redrawn and `ready` is true (for example, the list has loaded).
 */
export function useFocusAfter(ready = true) {
  const find = useRef<(() => HTMLElement | null) | null>(null);
  // On every render on purpose: the target may show up in any of the next ones.
  useEffect(() => {
    if (!ready || !find.current) return;
    const target = find.current();
    if (!target) return;
    find.current = null;
    target.focus();
  });
  return useCallback((next: () => HTMLElement | null) => { find.current = next; }, []);
}

/** The first of these ids that is on the page and can take the focus. */
export function firstById(...ids: Array<string | null | undefined>): HTMLElement | null {
  for (const id of ids) {
    const element = id ? document.getElementById(id) : null;
    if (element && !element.matches(":disabled")) return element;
  }
  return null;
}
