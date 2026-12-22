import { expect, type Locator, type Page } from "@playwright/test";
import { messagesFor, type Messages } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/config";

export type Theme = "light" | "dark";

/** Opens the pages in this language and theme, as someone who had already chosen them. */
export async function prefer(page: Page, { theme = "light", locale = "en" }: { theme?: Theme; locale?: Locale }, baseURL: string) {
  await page.context().addCookies([{ name: "theme", value: theme, url: baseURL }, { name: "locale", value: locale, url: baseURL }]);
  await page.addInitScript(([value]) => localStorage.setItem("theme", value), [theme]);
}

type Route = { path: string; ready: (page: Page, t: Messages) => Locator };

const firstId = (page: Page) => page.getByText(/^#\d+$/).first();

/** Every page of the app, and what only appears after its data has loaded. */
export const APP_ROUTES: Route[] = [
  { path: "/", ready: (page, t) => page.getByRole("heading", { name: t.dashboard.recent }) },
  { path: "/practice", ready: (page, t) => page.getByRole("button", { name: t.solver.start }) },
  { path: "/mock-exams", ready: (page, t) => page.getByRole("button", { name: t.simBuilder.create }) },
  { path: "/mock-exams/history", ready: firstId },
  { path: "/mock-exams/1", ready: (page, t) => page.getByRole("heading", { name: t.simRunner.results }) },
  { path: "/notebook", ready: firstId },
  { path: "/review", ready: (page, t) => page.getByRole("heading", { name: t.recommended.queue }) },
  { path: "/bank", ready: firstId },
  { path: "/import", ready: (page) => page.getByRole("heading", { level: 1 }) },
  { path: "/questions/new", ready: (page, t) => page.getByRole("button", { name: t.form.saveQuestion }).first() },
  { path: "/questions/101/edit", ready: (page, t) => page.getByRole("button", { name: t.form.saveChanges }).first() },
  { path: "/classify", ready: (page) => page.getByRole("article").first() },
  { path: "/history", ready: (page) => page.getByRole("article").first() },
  { path: "/analytics", ready: (page) => page.getByRole("application") },
  { path: "/settings", ready: (page) => page.getByRole("article").first() },
];

export async function open(page: Page, path: string, locale: Locale = "en") {
  const route = APP_ROUTES.find((item) => item.path === path)!;
  await page.goto(path);
  const ready = route.ready(page, messagesFor(locale));
  await expect(ready).toBeVisible();
  await expect(ready).toBeEnabled();
}
