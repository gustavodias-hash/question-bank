import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { createDemoClient } from "../lib/demo/client.ts";
import { createMemoryStorage } from "../lib/demo/storage.ts";
import { parseImportText } from "../lib/import-parser.ts";
import { parseQuestionLanguages, questionLanguageCode, questionLanguageName, readQuestionLanguage, sortQuestionLanguages } from "../lib/question-language.ts";
import { fixture } from "./helpers/api-routes.ts";
import { questionLanguageScenario } from "./helpers/question-language-scenario.ts";
import { studyDataSql } from "./helpers/study-data.ts";

const migrations = () => readdirSync("drizzle").filter((name) => name.endsWith(".sql")).sort();
const migrationOf = (column: string) => migrations().find((name) => readFileSync(`drizzle/${name}`, "utf8").includes(`ADD \`${column}\``))!;

test("Question language: the demo workspace follows the same path as the real Worker", async () => {
  let clock = Date.UTC(2026, 11, 22, 12, 0, 0);
  const client = createDemoClient({ storage: createMemoryStorage(), now: () => (clock += 1000), locale: () => "pt-BR" });
  await questionLanguageScenario(async (path, method = "GET", body) => {
    const response = await client.handle(new Request(`https://banco.example/api/${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));
    return { status: response.status, body: await response.json() };
  });
});

test("Question language: names, codes, filter values and what a person may write", () => {
  assert.deepEqual([questionLanguageName("en", "pt-BR"), questionLanguageName("pt-BR", "en"), questionLanguageCode("pt-BR"), questionLanguageCode("en")], ["Portuguese", "Inglês", "PT", "EN"]);
  assert.deepEqual(sortQuestionLanguages(["en", "pt-BR", "xx"]), ["pt-BR", "en"]);
  assert.deepEqual([parseQuestionLanguages([]), parseQuestionLanguages(["en, pt-BR", "en"]), parseQuestionLanguages(["en,"]), parseQuestionLanguages(["EN"])], [[], ["en", "pt-BR"], ["en"], null]);
  for (const value of ["Português", "portugues", "PT-BR", "pt_br", " pt ", "Portuguese"]) assert.equal(readQuestionLanguage(value), "pt-BR", value);
  for (const value of ["Inglês", "INGLES", "English", "en", "EN"]) assert.equal(readQuestionLanguage(value), "en", value);
  for (const value of ["", "fr", "Espanhol"]) assert.equal(readQuestionLanguage(value), null, value);
});

test("Question language: IDIOMA is optional in the import, in the question or in the header", () => {
  const body = "ENUNCIADO:\nTexto\nALTERNATIVAS:\nA) Um\nB) Dois\nGABARITO: A";
  const languages = (text: string) => parseImportText(text).candidates.map((candidate) => candidate.language);
  assert.deepEqual(languages(`# QUESTÃO 1\n${body}\n# QUESTÃO 2\nIDIOMA: English\n${body}`), ["pt-BR", "en"]);
  assert.deepEqual(languages(`IDIOMA: Inglês\n# QUESTÃO 1\n${body}\n# QUESTÃO 2\nIDIOMA: Português\n${body}`), ["en", "pt-BR"]);
  const unknown = parseImportText(`# QUESTÃO 1\nIDIOMA: Latim\n${body}`).candidates[0];
  assert.equal(unknown.language, "pt-BR");
  assert.ok(unknown.warnings.includes("Idioma desconhecido — revisão necessária."));
  assert.equal(parseImportText(`# QUESTÃO 1\nENUNCIADO:\nIDIOMA: English é parte do texto\nALTERNATIVAS:\nA) Um\nB) Dois`).candidates[0].language, "pt-BR", "content is not a label");
});

test("Question language: the migration only adds the column; nothing is lost and the old questions stay in pt-BR", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const target = migrationOf("language");
    const sql = readFileSync(`drizzle/${target}`, "utf8");
    for (const statement of sql.split("--> statement-breakpoint")) assert.match(statement.trim(), /^ALTER TABLE `(questions|import_candidates)` ADD `language` text DEFAULT 'pt-BR' NOT NULL;$/);
    db.exec("PRAGMA foreign_keys=ON");
    for (const name of migrations().filter((entry) => entry < target)) db.exec(readFileSync(`drizzle/${name}`, "utf8"));
    for (const statement of studyDataSql({ disciplines: 2, questions: 60, attempts: 90, simulations: 3 })) db.exec(statement);
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((row) => String(row.name));
    const snapshot = () => Object.fromEntries(tables.map((name) => [name, db.prepare(`SELECT * FROM "${name}"`).all().map((row) => {
      const copy: Record<string, unknown> = { ...row };
      delete copy.language;
      return copy;
    })]));
    const before = snapshot();
    assert.equal(before.questions.length, 60);
    db.exec(sql);
    assert.deepEqual(snapshot(), before);
    assert.deepEqual(db.prepare("SELECT language, COUNT(*) AS total FROM questions GROUP BY language").all().map((row) => ({ ...row })), [{ language: "pt-BR", total: 60 }]);
    assert.throws(() => db.exec("UPDATE questions SET language=NULL"));
  } finally { db.close(); }
});

test("Question language: the filter adds no query and keeps using the current indexes", async (t) => {
  const f = fixture(); t.after(() => f.sqlite.close());
  for (const sql of studyDataSql({ disciplines: 6, questions: 1300, attempts: 1500, simulations: 5 })) f.sqlite.exec(sql);
  f.sqlite.exec("UPDATE questions SET language='en' WHERE id%2=0");
  await f.call("app/api/meta/route.ts", "GET");
  const plan = (statements: Array<{ sql: string; args: unknown[] }>) => statements.flatMap(({ sql, args }) => f.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args as []).map((row) => String(row.detail)));
  for (const [route, query] of [["questions", "?page=1&pageSize=20"], ["questions", "?random=1&count=1&disciplineIds=1"], ["attempts", "?limit=50"], ["review", "?limit=100"]] as const) {
    const plain = await f.call(`app/api/${route}/route.ts`, "GET", undefined, undefined, query);
    const plainPlan = plan(plain.statements);
    const filtered = await f.call(`app/api/${route}/route.ts`, "GET", undefined, undefined, `${query}&languages=en`);
    assert.deepEqual([plain.status, filtered.status], [200, 200], route);
    assert.equal(filtered.d1Queries, plain.d1Queries, `${route}: the filter must not add a query`);
    const scans = (lines: string[]) => lines.filter((line) => /^SCAN (q|a|questions|attempts)\b(?!.*INDEX)/.test(line)).length;
    assert.ok(scans(plan(filtered.statements)) <= scans(plainPlan), `${route}: ${plan(filtered.statements).join(" | ")}`);
  }
});
