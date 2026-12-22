import { expect, test } from "@playwright/test";
import { SESSION_FILE } from "./support/session";

test("sign in to the demo once", async ({ page }) => {
  await page.goto("/auth/login");
  await page.getByRole("button", { name: "Try Demo" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page).toHaveURL("/");
  // Only the cookies matter: each test starts with its own empty browser storage, so with a clean demo.
  await page.context().storageState({ path: SESSION_FILE });
});
