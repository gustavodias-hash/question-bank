import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_BASE_TEXTS, DEMO_QUESTION_SEEDS } from "../lib/demo/dataset.ts";
import { DEMO_BASE_TEXTS_PT_BR, DEMO_QUESTION_SEEDS_PT_BR } from "../lib/demo/dataset-pt-br.ts";
import { DEMO_MEDIA, DEMO_MEDIA_PT_BR } from "../lib/demo/media.ts";

const comment = (id: number) => [...DEMO_QUESTION_SEEDS, ...DEMO_QUESTION_SEEDS_PT_BR].find((question) => question.id === id)!.comment!;

// The app shows plain text: "f_k" and "x^(−p)" appear with the underscore and the caret.
test("Demo: no question, passage or figure shows a formula as raw text", () => {
  const texts = [
    ...[...DEMO_QUESTION_SEEDS, ...DEMO_QUESTION_SEEDS_PT_BR].map((question) => [`question ${question.id}`, [question.statement, ...question.options.flat(), question.comment].join("\n")]),
    ...[...DEMO_BASE_TEXTS, ...DEMO_BASE_TEXTS_PT_BR].map((passage) => [`passage ${passage.id}`, `${passage.title}\n${passage.content}`]),
    ...[...DEMO_MEDIA, ...DEMO_MEDIA_PT_BR].map((figure) => [`figure ${figure.id}`, figure.altText]),
  ];
  for (const [name, text] of texts) assert.deepEqual(text.match(/.{0,12}(?:\^|[\p{L}\d)]_|\\[a-z]|\$).{0,12}/gu), null, name);
});

test("Demo: the charge of the capacitor is written the same way in both languages", () => {
  assert.match(comment(115), /V\(t\) = ε\(1 − exp\(−t\/τ\)\)\.\nAt t = 0\.10 s = τ: V = 12 [\s\S]*V = 12 · \(1 − exp\(−0\.001\)\) ≈ 0\.012 V/);
  assert.match(comment(215), /V\(t\) = ε\(1 − exp\(−t\/τ\)\)\.\nEm t = 0,10 s = τ: V = 12 [\s\S]*V = 12 · \(1 − exp\(−0,001\)\) ≈ 0,012 V/);
});
