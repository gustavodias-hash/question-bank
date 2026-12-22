import assert from "node:assert/strict";
import test, { after, afterEach } from "node:test";

import { createDemoState, type DemoState } from "../lib/demo/state.ts";
import { closePage, closePages, doc, mountPage } from "./helpers/page-dom.ts";

afterEach(closePage);
after(closePages);

const fields = ["#statement", "#base-title", "#base-text", "#comment", ".qf-option textarea"];
const languages = () => [...new Set(fields.map((selector) => doc.querySelector(selector)!.getAttribute("lang")))];
const chosen = () => doc.querySelector("#question-language")!.textContent;

test("Question language: a new question starts in the interface language and follows it until chosen", async () => {
  const page = await mountPage("form", { locale: "pt-BR" });
  assert.equal(doc.querySelector('label[for="question-language"]')!.textContent, "Idioma da questão");
  assert.deepEqual([chosen(), languages()], ["Português", ["pt-BR"]]);
  await page.switchTo("en");
  assert.equal(doc.querySelector('label[for="question-language"]')!.textContent, "Question language");
  assert.deepEqual([chosen(), languages()], ["English", ["en"]]);
  await page.pick("#question-language", "Portuguese");
  await page.switchTo("pt-BR");
  await page.switchTo("en");
  assert.deepEqual([chosen(), languages()], ["Portuguese", ["pt-BR"]]);

  await page.type("#statement", "Quanto é dois mais dois?");
  for (const [index, field] of page.all(".qf-option textarea").entries()) { field.id = `option-${index}`; await page.type(`#option-${index}`, `Alternativa ${index}`); }
  await page.act(() => doc.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  const saved = (await page.storage.loadState() as DemoState).questions.find((question) => question.statement === "Quanto é dois mais dois?");
  assert.equal(saved?.language, "pt-BR");
});

test("Question language: editing shows and keeps the stored value", async () => {
  const state = createDemoState();
  state.questions.find((question) => question.id === 101)!.language = "pt-BR";
  const page = await mountPage("form", { locale: "en", state, editId: 101 });
  assert.deepEqual([chosen(), languages()], ["Portuguese", ["pt-BR"]]);
  await page.act(() => doc.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  assert.equal(page.requests.find((request) => request.method === "PATCH")?.body?.language, "pt-BR");
});

const source = [1, 2, 3].map((number) => `# QUESTÃO ${number}
${number === 1 ? "IDIOMA: Inglês\n" : number === 2 ? "IDIOMA: klingon\n" : ""}DISCIPLINA: Physics
ENUNCIADO:
Statement number ${number} about something different ${"abc".repeat(number)}
ALTERNATIVAS:
A) One
B) Two
GABARITO: A
`).join("\n");

test("Question language: the import review shows it, changes one question or all the selected ones", async () => {
  const page = await mountPage("importer", { locale: "en" });
  await page.type("#pasted-text", source);
  await page.act(() => doc.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  const editors = () => page.all(".import-candidate");
  assert.equal(doc.querySelector(".import-document-name")!.textContent, "Pasted text 1");
  assert.ok(page.all(".import-candidate p").some((node) => node.textContent === "Explicit metadata"));
  assert.doesNotMatch(doc.body.textContent!, /Texto colado|Metadado explícito/);
  const values = () => editors().map((editor) => editor.querySelector('[role="combobox"][aria-label="Question language"]')!.textContent);
  assert.equal(editors().length, 3, page.text());
  assert.deepEqual(values(), ["English", "Portuguese", "Portuguese"]);
  assert.match(editors()[1].textContent!, /Unknown language — needs review\./);
  assert.equal(editors()[0].querySelector("textarea")!.getAttribute("lang"), "en");

  // One question.
  const [second, third] = editors().slice(1).map((editor) => editor.querySelector<HTMLElement>("[id^=editor-]")!.id);
  await page.pick(`#${second} [role="combobox"][aria-label="Question language"]`, "English");
  assert.deepEqual(values(), ["English", "English", "Portuguese"]);

  // All the selected ones: the third leaves the selection and keeps its value.
  await page.act(() => doc.querySelector<HTMLElement>(`#select-candidate-${third.replace("editor-", "")}`)!.click());
  await page.pick('.import-selection [aria-label="Set language of selected"]', "Portuguese");
  assert.deepEqual(values(), ["Portuguese", "Portuguese", "Portuguese"]);
  await page.pick('.import-selection [aria-label="Set language of selected"]', "English");
  assert.deepEqual(values(), ["English", "English", "Portuguese"]);

  await page.click("Save review of selected", ".import-selection button");
  assert.deepEqual((await page.storage.loadState() as DemoState).candidates.map((candidate) => candidate.language), ["en", "en", "pt-BR"]);
  assert.deepEqual(values(), ["English", "English", "Portuguese"]);
});
