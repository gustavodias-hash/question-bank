import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { Locale } from "@/lib/i18n/config";
import { pressOn } from "./support/focus";
import { APP_ROUTES, open, prefer, type Theme } from "./support/pages";

// wcag22aa turns on the target size rule, which is off by default.
const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoViolations(page: Page, disabledRules: string[] = []) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).disableRules(disabledRules).analyze();
  expect(violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html.slice(0, 200)}`))).toEqual([]);
}

const COMBINATIONS: Array<{ theme: Theme; locale: Locale; width: number; height: number }> = [
  { theme: "light", locale: "en", width: 1440, height: 900 },
  { theme: "dark", locale: "en", width: 390, height: 844 },
  { theme: "light", locale: "pt-BR", width: 390, height: 844 },
];

for (const { theme, locale, width, height } of COMBINATIONS) {
  test.describe(`axe: ${theme}, ${locale}, ${width} px`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(({ page, baseURL }) => prefer(page, { theme, locale }, baseURL!));

    for (const { path } of APP_ROUTES) {
      test(path, async ({ page }) => {
        await open(page, path, locale);
        await expectNoViolations(page);
      });
    }

    for (const path of ["/auth/login", "/privacy"]) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expectNoViolations(page);
      });
    }
  });
}

test.describe("axe: states of the page", () => {
  test("mobile menu open", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "/");
    await pressOn(page.getByRole("button", { name: "Open navigation" }));
    await expect(page.getByRole("dialog", { name: "Main navigation" })).toBeVisible();
    await expectNoViolations(page);
  });

  test("Reset demo dialog", async ({ page }) => {
    await open(page, "/");
    await pressOn(page.getByRole("button", { name: /^Reset demo/ }));
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expectNoViolations(page);
  });

  for (const { width, height } of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`dialog that deletes a question with history, ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, "/bank");
      await pressOn(page.getByRole("button", { name: "Delete question 113" }));
      await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
      await expectNoViolations(page);
    });
  }

  test("open select", async ({ page }) => {
    await open(page, "/bank");
    await pressOn(page.getByRole("combobox", { name: "Filter by status" }));
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    // Radix hides the rest of the page with aria-hidden while the list is open and holds the focus
    // in it, which axe cannot tell from a real aria-hidden-focus. Proved below: Tab does not leave.
    await expectNoViolations(page, ["aria-hidden-focus"]);
    for (const key of ["Tab", "Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      await expect(list.locator(":focus")).toHaveCount(1);
    }
  });

  test("graded answer", async ({ page }) => {
    await open(page, "/practice");
    await pressOn(page.getByRole("button", { name: "Start questions" }));
    await pressOn(page.getByRole("radiogroup", { name: "Options" }).getByRole("radio").first(), "Space");
    await pressOn(page.getByRole("button", { name: "Confirm answer" }));
    await expect(page.getByText(/^Result: /)).toBeVisible();
    await expectNoViolations(page);
  });

  test("search without results", async ({ page }) => {
    await open(page, "/bank");
    await page.getByRole("textbox", { name: "Search questions" }).focus();
    await page.keyboard.type("no question has this text");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "No questions found" })).toBeVisible();
    await expectNoViolations(page);
  });
});

test.describe("reflow at 320 px (zoom of 400%)", () => {
  test.use({ viewport: { width: 320, height: 800 } });
  for (const { path } of APP_ROUTES) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await open(page, path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
  for (const path of ["/auth/login", "/privacy"]) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});

// WCAG 2.5.3: someone who says "click PT" must reach the button that shows PT.
test.describe("the accessible name starts with the visible text", () => {
  for (const locale of ["en", "pt-BR"] as const) {
    test(`EN and PT buttons, interface in ${locale}`, async ({ page, baseURL }) => {
      await prefer(page, { locale }, baseURL!);
      await open(page, "/", locale);
      for (const code of ["EN", "PT"]) {
        await expect(page.getByRole("button", { name: new RegExp(`^${code}\\b`) })).toHaveText(code);
      }
    });
  }

  test("brand, with the menu open and collapsed", async ({ page }) => {
    await open(page, "/");
    await expect(page.getByRole("link", { name: "Question Bank", exact: true }).first()).toHaveAttribute("href", "/");
    await pressOn(page.getByRole("button", { name: "Collapse navigation" }));
    await expect(page.getByRole("button", { name: "Expand navigation" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Question Bank — home", exact: true })).toHaveAttribute("href", "/");
  });
});
