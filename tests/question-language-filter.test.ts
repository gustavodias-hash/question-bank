import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";

import { createDemoState } from "../lib/demo/state.ts";
import { closePage, closePages, doc, mountPage, type PageName } from "./helpers/page-dom.ts";

afterEach(closePage);
after(closePages);

/** Half of the bank in each language: odd ids in English, even ids in Portuguese. */
const languageOf = (id: number) => (id % 2 ? "en" : "pt-BR");
function mixedBank() {
  const state = createDemoState();
  for (const question of state.questions) question.language = languageOf(question.id);
  return state;
}
function singleLanguageBank() {
  const state = createDemoState();
  for (const question of state.questions) question.language = "en";
  return state;
}
const PAGES: PageName[] = ["practice", "mockExams", "bank", "notebook", "review", "history"];

test("Question language filter: only appears when the bank has questions in more than one language", async () => {
  for (const name of PAGES) {
    const single = await mountPage(name, { locale: "pt-BR", state: singleLanguageBank() });
    assert.equal(single.filter(), null, name);
    assert.equal(single.requests.some((request) => request.url.includes("languages=")), false, name);
    assert.equal(doc.querySelector("[data-question-language]"), null, `${name}: no mark either`);
  }
  for (const name of PAGES) {
    const page = await mountPage(name, { state: mixedBank() });
    assert.deepEqual(page.filter(), ["All", "Portuguese", "English*"], name);
    assert.equal(doc.querySelector("[data-question-language-filter]")!.closest("details"), null, `${name}: in sight, not among the optional filters`);
  }
});

test("Question language filter: starts in the interface language, follows it and then respects the choice", async () => {
  for (const [name, path] of [["practice", "/api/questions?random"], ["bank", "/api/questions?page"], ["notebook", "/api/review?"], ["review", "/api/review?"], ["history", "/api/attempts?"]] as const) {
    const page = await mountPage(name, { locale: "pt-BR", state: mixedBank() });
    const languages = () => page.urls(path).map((url) => new URL(url, "https://bank.test").searchParams.get("languages"));
    assert.deepEqual(page.filter(), ["Todos", "Português*", "Inglês"], name);
    assert.ok(languages().length > 0 && languages().every((value) => value === "pt-BR"), `${name}: the first request is already filtered (${languages()})`);
    await page.switchTo("en");
    assert.deepEqual(page.filter(), ["All", "Portuguese", "English*"], `${name}: follows the interface`);
    assert.equal(languages().at(-1), "en", name);
    await page.choose("All");
    assert.equal(languages().at(-1), null, name);
    await page.switchTo("pt-BR");
    assert.deepEqual(page.filter(), ["Todos*", "Português", "Inglês"], `${name}: keeps the choice`);
    assert.equal(languages().at(-1), null, name);
  }
});

test("Question language filter: a practice session never mixes languages unless asked to", async () => {
  const page = await mountPage("practice", { locale: "pt-BR", state: mixedBank(), query: "quantity=5" });
  await page.click("Iniciar questões");
  const session = (await page.storage.loadState())!;
  const [url] = page.urls("/api/questions?").filter((entry) => entry.includes("session=1"));
  assert.match(url, /languages=pt-BR/);
  const queue = page.urls("/api/questions?").at(-1)!;
  const ids = new URL(queue, "https://bank.test").searchParams.get("ids")!.split(",").map(Number);
  assert.equal(ids.length, 5);
  assert.ok(ids.every((id) => languageOf(id) === "pt-BR"), String(ids));
  assert.doesNotMatch(queue, /languages=/, "inside the session the queue goes by its ids");
  assert.ok((session as ReturnType<typeof createDemoState>).questions.length);

  const statement = doc.querySelector(".study-statement")!;
  assert.equal(statement.getAttribute("lang"), "pt-BR");
  assert.equal(doc.querySelector(".answer-content")!.getAttribute("lang"), "pt-BR");
  assert.deepEqual([...doc.querySelectorAll(".solver-question-meta [data-question-language] span")].map((node) => [node.textContent, node.getAttribute("aria-hidden")]), [["PT", "true"], ["Português", null]]);
});

test("Question language filter: a session opened by ids keeps every question of the list", async () => {
  const ids = "101,102,103,104";
  const page = await mountPage("practice", { locale: "pt-BR", state: mixedBank(), query: `ids=${ids}&quantity=4&mode=Caderno&review=1&autostart=1` });
  assert.ok(page.urls("/api/questions?").length > 0);
  assert.equal(page.requests.some((request) => request.url.includes("languages=")), false);
  assert.ok(page.urls("/api/questions?").every((url) => new URL(url, "https://bank.test").searchParams.get("ids") === ids));

  const setup = await mountPage("practice", { locale: "pt-BR", state: mixedBank(), query: `ids=${ids}&quantity=4` });
  assert.equal(setup.filter(), null, "the questions are already chosen");
  assert.equal(setup.requests.some((request) => request.url.includes("languages=")), false);
});

test("Question language filter: the review counts, lists and starts only the chosen language", async () => {
  const page = await mountPage("review", { state: mixedBank() });
  const ids = () => new URLSearchParams(doc.querySelector<HTMLAnchorElement>('main a[href^="/practice?"]')!.getAttribute("href")!.split("?")[1]).get("ids")!.split(",").map(Number);
  const metric = () => Number(doc.querySelector(".metric-strip dd")!.textContent);
  assert.ok(ids().length > 0 && ids().every((id) => languageOf(id) === "en"), String(ids()));
  const english = metric();
  await page.choose("Portuguese");
  assert.ok(ids().length > 0 && ids().every((id) => languageOf(id) === "pt-BR"), String(ids()));
  const portuguese = metric();
  await page.choose("All");
  assert.equal(metric(), english + portuguese);
  assert.match(page.urls("/api/review?")[0], /limit=100&languages=en/, "filtered in the query, before the limit");
});

test("Question language filter: one control for the whole mock exam changes the availability notice at once", async () => {
  const page = await mountPage("mockExams", { state: mixedBank() });
  const quantity = doc.querySelector<HTMLInputElement>('main input[type="number"]')!;
  await page.act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(quantity, "15");
    quantity.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const create = () => page.act(() => doc.querySelector<HTMLButtonElement>(".sim-create-button")!.click());
  const available = () => Number(/([\d]+)\D*$/.exec(page.all("button").find((node) => /^(Use|Reduce|Lower|Create)[^]*\d/.test(node.textContent ?? ""))?.textContent ?? "")?.[1] ?? NaN);
  await create();
  const posts = () => page.requests.filter((request) => request.method === "POST");
  assert.deepEqual((posts()[0].body!.filters as { languages: string[] }).languages, ["en"]);
  const notice = () => doc.querySelector(".sim-insufficient");
  assert.ok(notice(), page.text());
  const english = notice()!.textContent;
  assert.ok(available() > 0, english!);
  await page.choose("Portuguese");
  assert.notEqual(notice()!.textContent, english, "the numbers follow the language");
  assert.deepEqual([posts()[1].body!.checkOnly, (posts()[1].body!.filters as { languages: string[] }).languages], [true, ["pt-BR"]]);
  await page.click("See all languages");
  assert.equal(notice(), null, "15 questions exist in both languages together");
  assert.equal((await page.storage.loadState() as ReturnType<typeof createDemoState>).simulations.length, 1, "checking creates nothing");

  // The control belongs to the exam, not to a mode.
  assert.equal(page.all("[data-question-language-filter]").length, 1);
  await page.act(() => page.all<HTMLInputElement>('input[name="simulation-mode"]')[1].click());
  assert.deepEqual(page.filter(), ["All*", "Portuguese", "English"]);
});

test("Question language filter: the Bank lists it among the applied filters, clears it and edits it in bulk", async () => {
  const page = await mountPage("bank", { state: mixedBank() });
  const applied = () => doc.querySelector(".bank-applied-filters")?.textContent ?? "";
  const marks = () => page.all(".bank-table [data-question-language]").map((node) => node.getAttribute("data-question-language"));
  assert.match(applied(), /Question language: English/);
  assert.deepEqual([...new Set(marks())], ["en"]);
  assert.equal(marks().length, 8);
  assert.equal(doc.querySelector(".bank-question-excerpt")!.getAttribute("lang"), "en");
  await page.click("Clear filters");
  assert.deepEqual(page.filter(), ["All*", "Portuguese", "English"]);
  assert.equal(applied(), "");
  assert.deepEqual([...new Set(marks())].sort(), ["en", "pt-BR"]);

  // Bulk edit: everything becomes English, so the filter and the marks leave the page.
  await page.act(() => doc.querySelector<HTMLElement>('.bank-table th [role="checkbox"]')!.click());
  await page.act(() => doc.querySelector<HTMLElement>(".bank-bulk-choice")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })));
  const option = page.all('[role="option"]').find((node) => node.textContent === "Set language: English")!;
  assert.ok(option);
  await page.act(() => option.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
  await page.act(() => doc.querySelector<HTMLButtonElement>(".bank-bulk > button:not([role])")!.click());
  assert.equal(page.requests.filter((request) => request.url === "/api/questions/bulk")[0].body!.value, "en");
  assert.equal(page.filter(), null);
  assert.deepEqual(marks(), []);
});

test("Question language filter: an empty list offers every language", async () => {
  const state = mixedBank();
  // Everything answered or marked is English; the Portuguese questions were never studied.
  state.attempts = state.attempts.filter((attempt) => languageOf(attempt.questionId) === "en");
  state.reviewMarks = [];
  for (const question of state.questions) if (question.language === "pt-BR") question.status = "Desatualizada";
  for (const name of ["practice", "notebook", "review", "history"] as const) {
    const page = await mountPage(name, { locale: "pt-BR", state: structuredClone(state) });
    assert.equal(doc.querySelector("[data-empty-bank]"), null, `${name}: the bank is not empty`);
    await page.click("Ver todos os idiomas");
    assert.deepEqual(page.filter(), ["Todos*", "Português", "Inglês"], name);
    assert.equal(page.all("button").some((node) => node.textContent === "Ver todos os idiomas"), false, name);
  }
});

test("Question language filter: clearing the filtered history deletes only the chosen language", async () => {
  const page = await mountPage("history", { state: mixedBank() });
  const before = (await page.storage.loadState() as ReturnType<typeof createDemoState>).attempts;
  const english = before.filter((attempt) => languageOf(attempt.questionId) === "en").length;
  assert.deepEqual([...new Set(page.all(".history-entry [data-question-language]").map((node) => node.getAttribute("data-question-language")))], ["en"]);
  await page.act(() => page.all<HTMLButtonElement>(".history-management button")[0].click());
  await page.act(() => page.all<HTMLButtonElement>("[data-history-dialog] button").at(-1)!.click());
  const request = page.requests.find((entry) => entry.method === "DELETE")!;
  assert.deepEqual([request.body!.languages, request.body!.expectedCount], [["en"], english]);
  const left = (await page.storage.loadState() as ReturnType<typeof createDemoState>).attempts;
  assert.equal(left.length, before.length - english);
  assert.ok(left.every((attempt) => languageOf(attempt.questionId) === "pt-BR"));
});
