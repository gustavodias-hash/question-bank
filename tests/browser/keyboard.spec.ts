import { expect, test, type Page } from "@playwright/test";
import { expectUsefulFocus, pressOn, tabThrough } from "./support/focus";
import { open } from "./support/pages";

// The main flows with the keyboard only: no click() in this file. JSDOM has no layout and does
// not move the focus when a control is disabled or removed, so only a real browser sees these.

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const alert = (page: Page) => page.getByRole("alertdialog");

/** Opens the dialog from a control, checks that the focus went in and stays in, closes it with Esc and expects the focus back. */
async function expectDialogReturnsFocus(page: Page, trigger: ReturnType<typeof button>, role: "alertdialog" | "dialog" = "alertdialog") {
  await pressOn(trigger);
  const dialog = page.getByRole(role);
  await expect(dialog).toBeVisible();
  await expectUsefulFocus(page);
  await page.keyboard.press("Tab");
  await expectUsefulFocus(page);
  // A dialog that is still asking the server cannot be closed yet.
  if (role === "alertdialog") await expect(dialog.getByRole("button", { name: /^(Cancel|Keep answering)$/ })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectUsefulFocus(page);
}

test.describe("practice", () => {
  test("start, answer, confirm and go to the next question", async ({ page }) => {
    await open(page, "/practice");
    await pressOn(button(page, "Start questions"));
    const options = page.getByRole("radiogroup", { name: "Options" });
    await expect(options).toBeVisible();
    await expect(page.getByText("Question 1 of 10")).toBeVisible();
    await expectUsefulFocus(page);
    await expect(page.getByRole("group", { name: "Question 1 of 10" })).toBeFocused();

    await pressOn(options.getByRole("radio").first(), "Space");
    await expect(options.getByRole("radio").first()).toBeChecked();
    await expectUsefulFocus(page);

    await pressOn(button(page, "Confirm answer"));
    await expect(page.getByText(/^Result: /)).toBeVisible();
    await expectUsefulFocus(page);

    await pressOn(button(page, "Next question"));
    await expect(page.getByText("Question 2 of 10")).toBeVisible();
    await expect(options).toBeVisible();
    await expectUsefulFocus(page);
    await expect(page.getByRole("group", { name: "Question 2 of 10" })).toBeFocused();
  });
});

test("practice: lowering the number of questions to what exists goes to the number field", async ({ page }) => {
  await open(page, "/practice");
  const quantity = page.getByRole("spinbutton", { name: "Number of questions" });
  await quantity.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("100");
  // The demo has 15 questions in English.
  await pressOn(button(page, "Use 15"));
  await expect(quantity).toHaveValue("15");
  await expect(quantity).toBeFocused();
  await expectUsefulFocus(page);
});

test.describe("mock exams", () => {
  test("create, answer, cancel the confirmation, finish", async ({ page }) => {
    await open(page, "/mock-exams");
    await pressOn(button(page, "Create mock exam"));
    const options = page.getByRole("radiogroup", { name: "Mock exam options" });
    await expect(options).toBeVisible();

    await pressOn(options.getByRole("radio").first(), "Space");
    await pressOn(button(page, "Save answer"));
    await expect(page.getByText("1 answered · 9 unanswered")).toBeVisible();
    await expectUsefulFocus(page);

    await expectDialogReturnsFocus(page, button(page, "Finish mock exam"));

    await pressOn(button(page, "Finish mock exam"));
    await pressOn(button(page, "Finish and grade"));
    await expect(page.getByRole("heading", { name: "Mock exam results" })).toBeVisible();
    await expect(alert(page)).toBeHidden();
    await expectUsefulFocus(page);
  });

  test("deleting a mock exam: cancel gives the focus back, confirming goes to the title", async ({ page }) => {
    await open(page, "/mock-exams/history");
    const remove = button(page, "Delete mock exam Mixed STEM Mock Exam: Set 1");
    await expectDialogReturnsFocus(page, remove);
    // It is the only one of the demo: without a next one, the title of the page.
    await pressOn(remove);
    await pressOn(button(page, "Delete permanently"));
    await expect(alert(page)).toBeHidden();
    await expect(remove).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expectUsefulFocus(page);
  });
});

test.describe("questions", () => {
  test("create a question, with a new exam board", async ({ page }) => {
    await open(page, "/questions/new");
    await pressOn(button(page, "Create exam board"));
    await expect(alert(page)).toBeVisible();
    await page.getByRole("textbox", { name: "Name", exact: true }).focus();
    await page.keyboard.type("Northern Board");
    await page.keyboard.press("Enter");
    await expect(alert(page)).toBeHidden();
    await expect(page.getByRole("combobox", { name: "Exam board" })).toHaveText("Northern Board");
    await expect(button(page, "Create exam board")).toBeFocused();
    await expectUsefulFocus(page);

    await page.getByRole("textbox", { name: "Question text" }).focus();
    await page.keyboard.type("Which data structure removes the oldest item first?");
    for (const [label, text] of [["A", "Stack"], ["B", "Queue"], ["C", "Tree"], ["D", "Heap"]]) {
      await page.getByRole("textbox", { name: `Option ${label}`, exact: true }).focus();
      await page.keyboard.type(text);
    }
    await pressOn(page.getByRole("combobox", { name: "Answer key" }));
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("B");
    await expect(page.getByRole("option", { name: "B", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("combobox", { name: "Answer key" })).toHaveText("B");
    await expectUsefulFocus(page);

    await pressOn(button(page, "Save question").last());
    await expect(page).toHaveURL("/bank");
    await expect(page.getByText("Which data structure removes the oldest item first?")).toBeVisible();
  });

  for (const name of ["Create exam board", "Create institution", "Create exam", "Create role", "Create subject", "Create topic"]) {
    test(`the "${name}" dialog gives the focus back`, async ({ page }) => {
      await open(page, "/questions/new");
      await expectDialogReturnsFocus(page, button(page, name));
    });
  }

  test('the "Create subtopic" dialog gives the focus back', async ({ page }) => {
    await open(page, "/questions/101/edit");
    await expectDialogReturnsFocus(page, button(page, "Create subtopic"));
  });

  test("deleting an option keeps the focus in the list", async ({ page }) => {
    await open(page, "/questions/new");
    // C is followed by D, which takes its letter: the same button of the next item.
    await pressOn(button(page, "Delete option C"));
    await expect(button(page, "Delete option D")).toBeHidden();
    await expect(button(page, "Delete option C")).toBeFocused();
    await expectUsefulFocus(page);
    // Now C is the last one, and with two options left none can be deleted: the title of the list.
    await page.keyboard.press("Enter");
    await expect(button(page, "Delete option C")).toBeHidden();
    await expect(page.getByText("Content of each option")).toBeFocused();
    await expectUsefulFocus(page);
  });

  test("the dialog that deletes the question being edited takes the focus and gives it back", async ({ page }) => {
    await open(page, "/questions/101/edit");
    await expectDialogReturnsFocus(page, button(page, "Delete question"));
  });
});

test.describe("bank", () => {
  test("delete a question, with both confirmations", async ({ page }) => {
    await open(page, "/bank");
    const triggers = button(page, /^Delete question \d+$/);
    const names = await triggers.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")!));
    const position = names.indexOf("Delete question 101");
    await expectDialogReturnsFocus(page, button(page, "Delete question 101"));

    await pressOn(button(page, "Delete question 101"));
    await expectUsefulFocus(page);
    await pressOn(button(page, "Continue"));
    await expect(alert(page)).toContainText("Confirm permanent deletion of question #101?");
    await expectUsefulFocus(page);
    await pressOn(button(page, "Delete permanently"));
    await expect(alert(page)).toBeHidden();
    await expect(button(page, "Delete question 101")).toBeHidden();
    // The next row, or the title of the page when it was the last one.
    const next = names[position + 1];
    await expect(next ? button(page, next) : page.getByRole("heading", { level: 1 })).toBeFocused();
    await expectUsefulFocus(page);
  });

  test("in a small window, the keyboard reaches the list of consequences", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "/bank");
    // This one has attempts, a mock exam and flags: the longest list of the demo.
    await pressOn(button(page, "Delete question 113"));
    await expect(button(page, "Continue")).toBeEnabled();
    // Whatever scrolls inside the dialog is a stop of the Tab key, with a role and a name.
    const unreachable = await alert(page).evaluate((dialog) => [...dialog.querySelectorAll<HTMLElement>("*")]
      .filter((el) => el.scrollHeight > el.clientHeight + 1 && ["auto", "scroll"].includes(getComputedStyle(el).overflowY))
      .filter((el) => el.tabIndex !== 0 || !el.getAttribute("role") || !(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby")))
      .map((el) => el.outerHTML.slice(0, 120)));
    expect(unreachable).toEqual([]);
  });

  test("the question panel gives the focus back", async ({ page }) => {
    await open(page, "/bank");
    await expectDialogReturnsFocus(page, button(page, "View question 101"), "dialog");
  });

  test("clearing the filters goes to the search field", async ({ page }) => {
    await open(page, "/bank");
    const search = page.getByRole("textbox", { name: "Search questions" });
    await search.focus();
    await page.keyboard.type("Dijkstra");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Selected criteria")).toBeVisible();
    await pressOn(button(page, "Clear filters").first());
    await expect(page.getByText("Selected criteria")).toBeHidden();
    await expect(search).toBeFocused();
    await expectUsefulFocus(page);
  });
});

test.describe("notebook, review and history", () => {
  test("unflagging a question goes to the next one", async ({ page }) => {
    // The demo starts with one flag: add another, so that there is a next one.
    await open(page, "/bank");
    await pressOn(button(page, "View question 101"));
    await pressOn(button(page, "Mark for review"));
    await expect(page.getByText("Question marked for review.")).toBeVisible();
    await open(page, "/notebook");
    const flags = button(page, "Unflag");
    await expect(flags).toHaveCount(2);
    await pressOn(flags.first());
    await expect(flags).toHaveCount(1);
    await expect(flags).toBeFocused();
    await expectUsefulFocus(page);
    await page.keyboard.press("Enter");
    await expect(flags).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expectUsefulFocus(page);
  });

  for (const path of ["/review", "/history"]) {
    test(`${path}: showing every language keeps the focus in the filter`, async ({ page }) => {
      await open(page, path);
      // The history of the demo is in the language of the first visit, so Portuguese is empty.
      const filter = page.getByRole("group", { name: "Question language" });
      await pressOn(filter.getByRole("radio", { name: "Portuguese" }), "Space");
      await pressOn(button(page, "See all languages"));
      await expect(button(page, "See all languages")).toBeHidden();
      await expect(filter.getByRole("radio", { name: "All" })).toBeFocused();
      await expect(filter.getByRole("radio", { name: "All" })).toBeChecked();
      await expectUsefulFocus(page);
    });
  }

  test("delete one attempt, then open and cancel Clear all history", async ({ page }) => {
    await open(page, "/history");
    const rows = button(page, /^Delete attempt \d+$/);
    const [first, second] = await rows.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")!));
    await expectDialogReturnsFocus(page, button(page, first));
    await pressOn(button(page, first));
    await pressOn(button(page, "Delete 1"));
    await expect(alert(page)).toBeHidden();
    await expect(button(page, first)).toBeHidden();
    await expect(button(page, second)).toBeFocused();
    await expectUsefulFocus(page);

    await expectDialogReturnsFocus(page, button(page, "Clear all history"));
  });
});

test.describe("classification", () => {
  test("reclassifying and saving a classification keep the focus", async ({ page }) => {
    await open(page, "/classify");
    await pressOn(button(page, "Reclassify automatic questions"));
    await expect(page.getByText(/question\(s\) reclassified\.$/)).toBeVisible();
    await expect(button(page, "Reclassify automatic questions")).toBeFocused();
    await expectUsefulFocus(page);

    const questions = page.getByRole("article");
    const total = await questions.count();
    await pressOn(questions.first().getByRole("button", { name: "Save classification" }));
    await expect(page.getByText(/^Question \d+ classified\.$/)).toBeVisible();
    await expect(questions).toHaveCount(total - 1);
    const next = total > 1 ? questions.first().getByRole("button", { name: "Save classification" }) : page.getByRole("heading", { name: "Review queue" });
    await expect(next).toBeFocused();
    await expectUsefulFocus(page);
  });
});

test.describe("settings", () => {
  test("the dialogs that edit and delete a subject take the focus and give it back", async ({ page }) => {
    await open(page, "/settings");
    const subject = page.getByRole("article").first();
    await expectDialogReturnsFocus(page, subject.getByRole("button", { name: /^Edit / }));
    await expectDialogReturnsFocus(page, subject.getByRole("button", { name: /^Delete / }));
  });

  test("deactivating a subject keeps the focus on the button", async ({ page }) => {
    await open(page, "/settings");
    const subject = page.getByRole("article").first();
    const toggle = subject.getByRole("button", { name: /^(Deactivate|Activate) / });
    await expect(toggle).toHaveText("Deactivate");
    await pressOn(toggle);
    await expect(toggle).toHaveText("Activate");
    await expect(toggle).toBeFocused();
    await expectUsefulFocus(page);
  });

  test("switch the language", async ({ page }) => {
    await open(page, "/settings");
    const portuguese = page.getByRole("group", { name: "Language" }).getByRole("button", { name: /^PT/ });
    await pressOn(portuguese);
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Configurações");
    await expect(page.getByRole("group", { name: "Idioma" }).getByRole("button", { name: /^PT/ })).toBeFocused();
    await expectUsefulFocus(page);
  });
});

test("Reset demo: cancel gives the focus back, confirming restores the data", async ({ page }) => {
  await open(page, "/notebook");
  const flags = button(page, "Unflag");
  const total = await flags.count();
  await pressOn(flags.first());
  await expect(flags).toHaveCount(total - 1);

  const reset = button(page, "Reset demo: restore the initial sample data");
  await expectDialogReturnsFocus(page, reset);

  await pressOn(reset);
  const reloaded = page.waitForEvent("load");
  await pressOn(alert(page).getByRole("button", { name: "Reset demo" }));
  await reloaded;
  await expect(flags).toHaveCount(total);
});

test("the mobile menu takes the focus and gives it back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/");
  await expectDialogReturnsFocus(page, button(page, "Open navigation"), "dialog");
});

test.describe("a full round with Tab: every stop has a name, a focus ring and is visible", () => {
  for (const path of ["/", "/bank", "/analytics", "/settings"]) {
    test(path, async ({ page }) => {
      await open(page, path);
      const stops = await tabThrough(page);
      expect(stops.length).toBeGreaterThan(20);
      expect(stops.filter((stop) => !stop.name || !stop.ring || stop.problem)).toEqual([]);
    });
  }
});
