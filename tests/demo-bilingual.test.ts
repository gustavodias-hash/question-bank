/* eslint-disable @typescript-eslint/no-explicit-any -- the demo API JSON payloads are inspected loosely here. */
import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";

import { createDemoClient } from "../lib/demo/client.ts";
import { DEMO_CATALOG, DEMO_DISCIPLINES, DEMO_SUBTOPICS, DEMO_TOPICS } from "../lib/demo/dataset.ts";
import { DEMO_CATALOG_PT_BR, DEMO_NAMES_PT_BR, DEMO_SOURCE_NAME_PT_BR } from "../lib/demo/dataset-pt-br.ts";
import { handleDemoRequest } from "../lib/demo/handler.ts";
import { DEMO_MEDIA, DEMO_MEDIA_PT_BR } from "../lib/demo/media.ts";
import { createDemoState, type DemoState } from "../lib/demo/state.ts";
import { createMemoryStorage } from "../lib/demo/storage.ts";
import { closePage, closePages, doc, mountPage, type PageLocale, type PageName } from "./helpers/page-dom.ts";

afterEach(closePage);
after(closePages);

const shared = [...DEMO_DISCIPLINES, ...DEMO_TOPICS, ...DEMO_SUBTOPICS, ...DEMO_CATALOG.filter((entry) => entry.kind === "difficulty")];
const names: Record<PageLocale, string[]> = { en: shared.map((entry) => entry.name), "pt-BR": shared.map((entry) => DEMO_NAMES_PT_BR[entry.id]) };
const other = (locale: PageLocale): PageLocale => (locale === "en" ? "pt-BR" : "en");

/** Words that exist in only one of the two interfaces, in the text a visitor reads (question text aside). */
const foreign: Record<PageLocale, RegExp> = {
  en: /[ãõçáâéêíóôú]|\b(questão|questões|matéria|assunto|filtros|todos|todas|responder|idioma|nenhum)\b/i,
  "pt-BR": /\b(the|questions?|subjects?|topics?|filters|answers?|language|review|history|settings|none|all)\b/i,
};
function interfaceText() {
  const copy = doc.querySelector("main")!.cloneNode(true) as HTMLElement;
  // Radix mirrors each select in a hidden native one, aria-hidden, which updates one render later.
  // Text of questions, and the names of the exams, which are proper nouns.
  for (const node of copy.querySelectorAll("select[aria-hidden=true], [lang], .solver-exam, .sim-exam, .shell-language")) node.remove();
  const attributes = [...copy.querySelectorAll("[aria-label], [placeholder], [title]")].flatMap((node) => ["aria-label", "placeholder", "title"].map((name) => node.getAttribute(name) ?? ""));
  const text = [copy.innerHTML.replace(/<[^>]+>/g, "\n"), ...attributes].join("\n");
  // "Enlarge image: ..." repeats the description of the figure, which belongs to the question.
  return [...DEMO_MEDIA, ...DEMO_MEDIA_PT_BR].reduce((rest, item) => rest.replaceAll(item.altText, ""), text).replaceAll("Brasília", "");
}
function assertOnlyIn(locale: PageLocale, where: string) {
  const text = interfaceText();
  const wrong = text.split("\n").filter((line) => foreign[locale].test(line));
  assert.deepEqual(wrong, [], `${where}: interface text in the other language`);
  const own = new Set(names[locale]);
  for (const name of names[other(locale)]) if (!own.has(name)) assert.ok(!text.split("\n").some((line) => line.includes(name)), `${where}: "${name}"`);
}
const available = () => Number(/\d+/.exec(doc.querySelector(".solver-start-bar, .solver-setup")!.textContent!.match(/(\d+)\s+(questions?|questões|questão)\s+(available|match|dispon)/i)?.[0] ?? "")?.[0] ?? NaN);

for (const locale of ["en", "pt-BR"] as const) {
  test(`Bilingual demo: Practice offers 15 questions in ${locale} and 30 with every language`, async () => {
    const page = await mountPage("practice", { locale });
    const counts = async () => (await (await page.client.handle(new Request(`https://bank.test${page.urls("/api/questions?").at(-1)}`))).json() as { total: number }).total;
    assert.equal(await counts(), 15);
    assert.equal(available(), 15);
    assertOnlyIn(locale, "practice");
    await page.choose(locale === "en" ? "All" : "Todos");
    assert.equal(await counts(), 30);
    assert.equal(available(), 30);
  });

  test(`Bilingual demo: no page mixes ${locale} with the other language, before or after a switch`, async () => {
    const list: PageName[] = ["practice", "mockExams", "mockExam", "bank", "notebook", "review", "history", "dashboard", "analytics", "classify", "settings", "form"];
    for (const name of list) {
      const page = await mountPage(name, { locale: other(locale) });
      assertOnlyIn(other(locale), name);
      await page.switchTo(locale);
      // The title of the finished exam belongs to the first visit, like the history.
      for (const node of doc.querySelectorAll(".sim-history-title, .sim-title")) node.remove();
      assertOnlyIn(locale, `${name} after the switch`);
      await closePage();
    }
  });
}

test("Bilingual demo: 30 questions, with the history, the mock exam and the names in the language of the first visit", () => {
  for (const locale of ["en", "pt-BR"] as const) {
    const state = createDemoState(Date.now(), locale);
    assert.deepEqual(["en", "pt-BR"].map((language) => state.questions.filter((question) => question.language === language).length), [15, 15]);
    const languages = (ids: number[]) => [...new Set(ids.map((id) => state.questions.find((question) => question.id === id)!.language))];
    assert.deepEqual(languages(state.attempts.map((attempt) => attempt.questionId)), [locale]);
    assert.deepEqual(languages(state.simulations[0].questions.map((question) => question.questionId)), [locale]);
    assert.deepEqual(languages(state.reviewMarks), [locale]);
    assert.equal(state.simulations[0].title, locale === "en" ? "Mixed STEM Mock Exam: Set 1" : "Simulado misto de exatas: prova 1");
    assert.deepEqual([...new Set(state.questions.filter((question) => question.language === "pt-BR").map((question) => question.sourceName))], [DEMO_SOURCE_NAME_PT_BR]);
    assert.deepEqual(state.entities.filter((entry) => entry.names).map((entry) => entry.name), names[locale]);
    assert.equal(state.entities.length, shared.length + DEMO_CATALOG.length - 3 + DEMO_CATALOG_PT_BR.length);
    assert.equal(state.media.length, 8);
  }
});

test("Bilingual demo: the names follow the language until the visitor changes them; Reset uses the current one", async () => {
  let locale: PageLocale = "en";
  const storage = createMemoryStorage();
  const client = createDemoClient({ storage, locale: () => locale });
  const call = async (path: string, method = "GET", body?: object) => {
    const response = await client.handle(new Request(`https://bank.test/api/${path}`, { method, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) }));
    return { status: response.status, body: await response.json() as any };
  };
  const subjects = async () => (await call("meta")).body.disciplines.map((entry: { name: string }) => entry.name);
  assert.deepEqual(await subjects(), ["Algorithms & Data Structures", "Calculus", "Discrete Mathematics", "Physics"]);
  // Changing only the order keeps the name in both languages; a new name is the visitor's.
  assert.equal((await call("settings/entities", "PATCH", { action: "update", kind: "discipline", id: 2, name: "Calculus", sortOrder: 1 })).status, 200);
  assert.equal((await call("settings/entities", "PATCH", { action: "update", kind: "discipline", id: 4, name: "My physics" })).status, 200);
  assert.equal((await call("settings/entities", "POST", { kind: "discipline", name: "Statistics" })).status, 201);
  locale = "pt-BR";
  assert.deepEqual([...await subjects()].sort(), ["Algoritmos e Estruturas de Dados", "Cálculo", "Matemática Discreta", "My physics", "Statistics"].sort());
  assert.equal((await call("questions/106")).body.question.disciplineName, "Cálculo");
  assert.equal((await call("questions/114")).body.question.disciplineName, "My physics");
  assert.ok((await call("questions?q=integrais&languages=en")).body.total > 0, "the search follows the names on screen");

  // An import may name the subject in either language.
  const text = (name: string) => `# QUESTÃO 1\nDISCIPLINA: ${name}\nENUNCIADO:\nUm enunciado qualquer sobre ${name}\nALTERNATIVAS:\nA) Um\nB) Dois\nGABARITO: A\n`;
  for (const name of ["Cálculo", "Calculus"]) {
    const candidate = (await call("imports", "POST", { items: [{ text: text(name) }] })).body.imports[0].candidates[0];
    assert.deepEqual([candidate.disciplineId, candidate.missingEntities], [2, []], name);
  }

  await client.reset();
  assert.deepEqual(await subjects(), ["Algoritmos e Estruturas de Dados", "Cálculo", "Matemática Discreta", "Física"]);
  const state = await storage.loadState() as DemoState;
  assert.ok(state.attempts.every((attempt) => attempt.questionId > 200));
});

test("Bilingual demo: a form being filled in keeps its choices and shows them in the new language", async () => {
  const page = await mountPage("form", { locale: "en", editId: 113 });
  const chosen = () => ["#discipline", "#topic", "#subtopic", "#difficulty"].map((selector) => doc.querySelector(selector)!.textContent);
  assert.deepEqual(chosen(), ["Physics", "Classical Mechanics", "Dynamics on an Incline", "Medium"]);
  await page.type("#statement", "Edited, not saved yet");
  await page.switchTo("pt-BR");
  assert.deepEqual(chosen(), ["Física", "Mecânica Clássica", "Dinâmica no Plano Inclinado", "Média"]);
  assert.equal(doc.querySelector<HTMLTextAreaElement>("#statement")!.value, "Edited, not saved yet");
});

test("Bilingual demo: the server layer follows the language of the request", async () => {
  const get = async (path: string, locale: PageLocale) => (await handleDemoRequest(new Request(`https://bank.test/api/${path}`), locale)).json() as Promise<any>;
  assert.equal((await get("meta", "pt-BR")).disciplines[3].name, "Física");
  assert.equal((await get("meta", "en")).disciplines[3].name, "Physics");
  assert.equal((await get("simulations?limit=5", "pt-BR")).simulations[0].title, "Simulado misto de exatas: prova 1");
  assert.deepEqual([...new Set((await get("attempts?limit=100", "pt-BR")).attempts.map((attempt: { language: string }) => attempt.language))], ["pt-BR"]);
});

test("Bilingual demo: switching the language during a practice keeps the question, the marked option and the score", async () => {
  const page = await mountPage("practice", { locale: "en", query: "ids=105,113,106&quantity=3&autostart=1" });
  const squeezed = (text: string) => text.replace(/\s/g, "");
  const statement = () => doc.querySelector(".study-statement")!.textContent;
  const taxonomy = () => page.all(".solver-taxonomy").map((node) => node.textContent);
  const option = (label: string) => doc.querySelector<HTMLElement>(`[role="radio"][value="${label}"]`)!;
  const score = () => page.all(".solver-session-toolbar span").slice(0, 2).map((node) => node.textContent!.match(/\d+/g)!.join("/"));
  const current = () => createDemoState().questions.find((entry) => squeezed(entry.statement) === squeezed(statement()!))!;
  const first = current();
  await page.act(() => option(first.answerKey!).click());
  await page.click("Confirm answer");
  await page.click("Next question");
  const [question, count] = [statement(), page.urls("/api/questions?").length];
  await page.act(() => option("B").click());
  const before = score();
  assert.deepEqual(before, ["2/3", "1/0"], "question 2 of 3, 1 correct, 0 incorrect");
  const subject = shared.map((entry) => entry.id).filter((id) => [current().disciplineId, current().topicId, current().subtopicId].includes(id));
  assert.deepEqual(taxonomy(), subject.map((id) => shared.find((entry) => entry.id === id)!.name));
  await page.switchTo("pt-BR");
  assert.deepEqual(taxonomy(), subject.map((id) => DEMO_NAMES_PT_BR[id]));
  assert.equal(statement(), question);
  assert.equal(option("B").getAttribute("aria-checked"), "true");
  assert.deepEqual(score(), before);
  assert.equal(page.urls("/api/questions?").length, count, "the question is not loaded again");
  const attempts = (await page.storage.loadState() as DemoState).attempts;
  assert.equal(attempts.at(-1)!.questionId, first.id);
});

test("Bilingual demo: a question under review is not offered in Practice", async () => {
  const state = createDemoState();
  state.questions.find((question) => question.id === 111)!.status = "Em revisão";
  const page = await mountPage("practice", { locale: "en", state });
  assert.equal(available(), 14);
  assert.equal(page.filter()!.at(-1), "English*");
});
