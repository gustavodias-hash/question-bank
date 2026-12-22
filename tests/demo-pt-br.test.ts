import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import {
  DEMO_BASE_TEXTS, DEMO_CATALOG, DEMO_DISCIPLINES, DEMO_QUESTION_SEEDS, DEMO_SUBTOPICS, DEMO_TOPICS,
} from "../lib/demo/dataset.ts";
import {
  DEMO_BASE_TEXTS_PT_BR, DEMO_CATALOG_PT_BR, DEMO_NAMES_PT_BR, DEMO_QUESTION_SEEDS_PT_BR,
} from "../lib/demo/dataset-pt-br.ts";
import { DEMO_MEDIA, DEMO_MEDIA_PT_BR } from "../lib/demo/media.ts";

// The Portuguese questions mirror the English ones, whose keys tests/demo-mode.test.ts
// recomputes. Same options, same key and the same numbers make them right too.

const pairs = DEMO_QUESTION_SEEDS.map((en) => [en, DEMO_QUESTION_SEEDS_PT_BR.find((pt) => pt.id === en.id + 100)!] as const);
const svgText = (svg: string) => new JSDOM(svg, { contentType: "image/svg+xml" }).window.document.documentElement.textContent ?? "";

/** Every number of a text, sorted, with the decimal comma read as a point. */
const numbers = (text: string) => [...text.matchAll(/\d+(?:[.,]\d+)?/g)].map(([value]) => value.replace(",", ".")).sort();
const symbols = (text: string) => [...text.matchAll(/[Θ√∫∂Σφθτμε∞≤≥≡≈∩∪∀∃¬∧→⌊⌋₀-₉⁰¹²³⁴-⁹⁻]/g)].map(([value]) => value).sort().join("");

test("Demo pt-BR: every question mirrors the English one", () => {
  assert.equal(DEMO_QUESTION_SEEDS_PT_BR.length, DEMO_QUESTION_SEEDS.length);
  for (const [en, pt] of pairs) {
    assert.ok(pt, `${en.id} has a Portuguese version`);
    for (const field of ["answerKey", "disciplineId", "topicId", "subtopicId", "difficultyId", "year", "originalNumber", "createdDaysAgo", "status", "classificationReviewRequired"] as const)
      assert.equal(pt[field], en[field], `${pt.id} ${field}`);
    assert.equal(pt.baseTextId, en.baseTextId === undefined ? undefined : en.baseTextId + 2, `${pt.id} passage`);
    assert.deepEqual(pt.options.map(([label]) => label), ["A", "B", "C", "D", "E"], `${pt.id} labels`);
    assert.equal(new Set(pt.options.map(([, content]) => content)).size, 5, `${pt.id} distinct options`);
    assert.equal(Boolean(pt.notes), Boolean(en.notes), `${pt.id} notes`);
  }
});

test("Demo pt-BR: numbers and symbols are the same as in English", () => {
  for (const [en, pt] of pairs) {
    assert.deepEqual(numbers(pt.statement), numbers(en.statement), `${pt.id} statement`);
    assert.equal(symbols(pt.statement), symbols(en.statement), `${pt.id} statement symbols`);
    en.options.forEach(([label, content], index) => {
      assert.deepEqual(numbers(pt.options[index][1]), numbers(content), `${pt.id} ${label}`);
      assert.equal(symbols(pt.options[index][1]), symbols(content), `${pt.id} ${label} symbols`);
    });
    assert.deepEqual(numbers(pt.comment), numbers(en.comment), `${pt.id} comment`);
  }
  DEMO_BASE_TEXTS.forEach((en, index) => {
    const pt = DEMO_BASE_TEXTS_PT_BR[index];
    assert.equal(pt.id, en.id + 2);
    assert.equal(pt.createdDaysAgo, en.createdDaysAgo);
    // The passage names its questions: 103 and 104 in English, 203 and 204 in Portuguese.
    assert.deepEqual(numbers(pt.content.replace(/\b20([34])\b/g, "10$1")), numbers(en.content), `passage ${pt.id}`);
  });
  DEMO_MEDIA.forEach((en, index) => {
    const pt = DEMO_MEDIA_PT_BR[index];
    assert.deepEqual(numbers(svgText(pt.svg)), numbers(svgText(en.svg)), `media ${pt.id}`);
    assert.deepEqual(numbers(pt.altText), numbers(en.altText), `media ${pt.id} alt`);
  });
});

test("Demo pt-BR: comments state the key and explain the other options", () => {
  for (const [, pt] of pairs) {
    assert.match(pt.comment, new RegExp(`^Gabarito: ${pt.answerKey}\\.`), `${pt.id}`);
    assert.match(pt.comment, /Por que as outras (alternativas estão erradas|afirmações são falsas):/, `${pt.id}`);
    for (const label of ["A", "B", "C", "D", "E"].filter((label) => label !== pt.answerKey))
      assert.match(pt.comment, new RegExp(`^• (?:[A-E] e )?${label}\\b| e ${label}\\b`, "m"), `${pt.id} explains ${label}`);
  }
});

test("Demo pt-BR: no English left, decimal commas and Brazilian notation", () => {
  // Letters with accents count as letters, so "força" is not "for".
  const english = /(?<!\p{L})(the|of|and|with|which|what|answer|is|are|from|for|because|graph|vertex|edge|block|ramp|switch|why|fails?|option|returns?|while|if|else)(?!\p{L})/iu;
  const fields: Array<[string, string]> = [
    ...DEMO_QUESTION_SEEDS_PT_BR.flatMap((q): Array<[string, string]> => [[`${q.id} statement`, q.statement], [`${q.id} comment`, q.comment], [`${q.id} notes`, q.notes ?? ""], ...q.options.map(([label, content]): [string, string] => [`${q.id} ${label}`, content])]),
    ...DEMO_BASE_TEXTS_PT_BR.flatMap((t): Array<[string, string]> => [[`passage ${t.id} title`, t.title], [`passage ${t.id}`, t.content]]),
    ...DEMO_MEDIA_PT_BR.flatMap((m): Array<[string, string]> => [[`media ${m.id} alt`, m.altText], [`media ${m.id} svg`, svgText(m.svg)]]),
    ...DEMO_CATALOG_PT_BR.map((e): [string, string] => [`catalog ${e.id}`, e.name]),
    ...Object.entries(DEMO_NAMES_PT_BR).map(([id, name]): [string, string] => [`name ${id}`, name]),
  ];
  for (const [where, text] of fields) {
    // "lower bound" is the usual name of the search, quoted once.
    assert.doesNotMatch(text.replace(/\("lower bound"\)/g, ""), english, where);
    assert.doesNotMatch(text, /\d\.\d|\bsin\b|\bgcd\b/, `${where} notation`);
  }
});

test("Demo pt-BR: shared subjects have a name, exams are fictional and ids do not collide", () => {
  const shared = [...DEMO_DISCIPLINES, ...DEMO_TOPICS, ...DEMO_SUBTOPICS, ...DEMO_CATALOG.filter((entry) => entry.kind === "difficulty")];
  assert.deepEqual(Object.keys(DEMO_NAMES_PT_BR).map(Number).sort((a, b) => a - b), shared.map((entry) => entry.id).sort((a, b) => a - b));
  const ids = [...DEMO_CATALOG, ...DEMO_CATALOG_PT_BR].map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const question of DEMO_QUESTION_SEEDS_PT_BR)
    for (const [kind, id] of [["board", question.boardId], ["organization", question.organizationId], ["contest", question.contestId], ["role", question.roleId]] as const)
      assert.ok(DEMO_CATALOG_PT_BR.some((entry) => entry.kind === kind && entry.id === id), `${question.id} ${kind}`);
  const media = [...DEMO_MEDIA, ...DEMO_MEDIA_PT_BR].map((item) => item.id);
  assert.deepEqual(media, [9001, 9002, 9003, 9004, 9005, 9006, 9007, 9008]);
  for (const item of DEMO_MEDIA_PT_BR)
    assert.ok(item.owner === "question" ? DEMO_QUESTION_SEEDS_PT_BR.some((q) => q.id === item.ownerId) : DEMO_BASE_TEXTS_PT_BR.some((t) => t.id === item.ownerId), `${item.id}`);
});
