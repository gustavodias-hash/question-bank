"use client";

import { createContext, useContext } from "react";
import { useI18n } from "@/components/providers/i18n-provider";

/** True inside a demo session (set by AppShell from the verified SSR session). */
export const DemoModeContext = createContext(false);
export const useDemoMode = () => useContext(DemoModeContext);

/**
 * The interface language when the data depends on it, or null when it does not. Only the demo has
 * subjects with a name in each language: its lists add this to their dependencies and load again
 * when the visitor switches. The owner's data is never reloaded by a switch.
 */
export function useDataLocale() {
  const demo = useDemoMode();
  const { locale } = useI18n();
  return demo ? locale : null;
}
