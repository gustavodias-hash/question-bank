import assert from "node:assert/strict";
import test from "node:test";

import { MAX_IMPORT_DOCUMENTS, MAX_STAGED_QUESTIONS, stagingQueryBudget } from "../lib/import-batch.ts";
import { localizeMessage } from "../lib/i18n/server-messages.ts";
import { parseImportText } from "../lib/import-parser.ts";

// D1 Free runs at most 50 queries per Worker invocation; a db.batch() counts as one.
const D1_FREE_QUERIES_PER_INVOCATION = 50;

test("Staging: the worst-case query count of a POST /api/imports fits the D1 Free limit", () => {
  assert.equal(MAX_IMPORT_DOCUMENTS, 10);
  assert.equal(MAX_STAGED_QUESTIONS, 40);
  assert.equal(stagingQueryBudget(MAX_IMPORT_DOCUMENTS), 43);
  assert.ok(stagingQueryBudget(MAX_IMPORT_DOCUMENTS) <= D1_FREE_QUERIES_PER_INVOCATION);
});

test("Staging: the cost per document does not depend on the number of questions or passages", async () => {
  const { readFileSync } = await import("node:fs");
  const route = readFileSync(new URL("../worker/domain/api/imports/route.ts", import.meta.url), "utf8");
  const loop = route.slice(route.indexOf("for (const [itemIndex, item] of items.entries())"), route.indexOf("const imports = ("));
  // Inside the per-candidate loop nothing awaits D1: statements are collected for the document batch.
  const candidateLoop = loop.slice(loop.indexOf("for (const candidate of parsed.candidates)"), loop.indexOf("const status ="));
  assert.doesNotMatch(candidateLoop, /await\s+db\./);
  assert.doesNotMatch(loop.slice(0, loop.indexOf("for (const candidate of parsed.candidates)")), /\.first<|\.run\(\)/);
});

test("Staging: the official example and a batch of 40 questions fit the limit", async () => {
  const { readFileSync } = await import("node:fs");
  const example = parseImportText(readFileSync(new URL("../docs/import-example.txt", import.meta.url), "utf8"));
  assert.ok(example.candidates.length <= MAX_STAGED_QUESTIONS);
  const text = Array.from({ length: 40 }, (_, i) => `# QUESTÃO ${i + 1}\nDISCIPLINA: Matemática\nEnunciado ${i + 1}\nA) Sim\nB) Não\nGABARITO: A`).join("\n\n");
  assert.equal(parseImportText(text).candidates.length, MAX_STAGED_QUESTIONS);
});

test("Staging: the limit-exceeded message is translated with the numbers", () => {
  const pt = "Este lote tem 57 questões; envie no máximo 40 por vez. Divida o arquivo e importe as partes separadamente. Nenhum documento deste lote foi processado.";
  assert.equal(localizeMessage(pt, "en"), "This batch has 57 questions; send at most 40 at a time. Split the file and import the parts separately. No document in this batch was processed.");
  assert.equal(localizeMessage(pt, "pt-BR"), pt);
});
