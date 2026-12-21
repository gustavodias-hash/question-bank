import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import {readFileSync,readdirSync} from "node:fs";
import type { NextRequest } from "next/server";
import { createUiLoader } from "./helpers/ui-module.ts";
import { classifyQuestionText } from "../lib/import-parser.ts";

const require = createRequire(import.meta.url);
const { Miniflare } = createRequire(require.resolve("wrangler"))("miniflare");
type Row = Record<string, string | number | null>;
type Result = { status: number; body: Record<string, unknown> };
type Prepared = D1PreparedStatement & { actual: D1PreparedStatement; sql: string };
type Handler = { PATCH(request: NextRequest): Promise<Response>; GET(request?: NextRequest): Promise<Response>; POST(request: NextRequest): Promise<Response> };

test("Classification 9C: invariants and transactions on a throwaway D1 with the real migrations", async (t) => {
  const mf = new Miniflare({ modules: true, compatibilityDate: "2026-05-22", cf: false,
    d1Databases: { DB: "classification-integrity-disposable" }, d1Persist: false,
    script: 'export default {fetch(){return new Response("local test only")}}' });
  const db: D1Database = await mf.getD1Database("DB");
  t.after(() => mf.dispose());
  for (const name of readdirSync("drizzle").filter((n) => n.endsWith(".sql")).sort())
    for (const sql of readFileSync(`drizzle/${name}`, "utf8").split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean)) await db.prepare(sql).run();

  let beforeBatch: (() => Promise<void>) | undefined, failRead = false, failResponse = false;
  let transport: "before" | "after" | null = null;
  const batches: string[][] = [];
  const wrap = (actual: D1PreparedStatement, sql: string): Prepared => ({
    actual, sql,
    bind(...values: unknown[]) { return wrap(actual.bind(...values), sql); },
    first: actual.first.bind(actual), all: actual.all.bind(actual), run: actual.run.bind(actual), raw: actual.raw.bind(actual),
  });
  const adapter = {
    prepare(sql: string) { return wrap(db.prepare(sql), sql); },
    async batch(statements: Prepared[]) {
      batches.push(statements.map((s) => s.sql));
      const transaction = statements.some((s) => s.sql.includes("AS classification_guard"));
      if (transaction && beforeBatch) { const hook = beforeBatch; beforeBatch = undefined; await hook(); }
      if (transaction && transport === "before") throw new Error("Simulated transport loss before delivery");
      const actual = statements.map((s) => failRead && transaction && s.sql.includes("LIMIT 500") ? db.prepare("SELECT * FROM audit_missing_response_table") : s.actual);
      const result = await db.batch(actual);
      if (transaction && transport === "after") throw new Error("Simulated transport loss after commit");
      return result;
    },
  };
  const load = createUiLoader({
    "@/db": { getD1: () => adapter },
    "./index": { getD1: () => adapter },
    "@/lib/import-parser": { classifyQuestionText },
    "@/lib/server/media": { attachQuestionImages: async (rows: unknown[]) => rows },
    "next/server": { NextResponse: { json(body: Record<string, unknown>, init?: ResponseInit) {
      if (failResponse && body.ok) { failResponse = false; throw new Error("Response serialization failed after commit"); }
      return Response.json(body, init);
    } } },
  });
  const handler = load<Handler>("worker/domain/api/classifications/route.ts");
  const bank = load<Handler>("worker/domain/api/questions/route.ts");
  const simulations = load<Handler>("worker/domain/api/simulations/route.ts");
  const { entityImpact } = load<{ entityImpact(kind: string, id: number): Promise<{ dependencies: Array<{ label: string; count: number }> }> }>("lib/server/deletion.ts");
  const { resolveImportEntities } = load<{ resolveImportEntities(body: object, current: object): Promise<{ values: Record<string, unknown>; error: string | null }> }>("lib/server/import-entities.ts");
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  const run = (sql: string, ...values: unknown[]) => db.prepare(sql).bind(...values).run();
  const all = async (sql: string, ...values: unknown[]) => (await db.prepare(sql).bind(...values).all<Row>()).results;
  const snapshot = () => all("SELECT id,discipline_id,topic_id,subtopic_id,subtopic,classification_method,classification_confidence,classification_review_required,statement,answer_key,comment,base_text_id FROM questions ORDER BY id");
  const request = (body?: object, url = "https://isolated.invalid/api/classifications", method = "PATCH") => Object.assign(new Request(url, { method, ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) }), { nextUrl: new URL(url) }) as NextRequest;
  const call = async (body: object): Promise<Result> => { const response = await handler.PATCH(request(body)); return { status: response.status, body: await response.json() }; };
  const apply = (overrides: object = {}) => ({ action: "update-one", ids: [1], disciplineId: 1, topicName: "Interpretação textual", subtopic: "Compreensão", classificationConfidence: "Alta", ...overrides });
  const first = async () => (await snapshot())[0];
  const integrity = async () => {
    assert.deepEqual(await all("PRAGMA foreign_key_check"), []);
    assert.deepEqual(await all(`SELECT q.id FROM questions q LEFT JOIN topics t ON t.id=q.topic_id LEFT JOIN subtopics s ON s.id=q.subtopic_id
      WHERE (q.topic_id IS NOT NULL AND (t.id IS NULL OR t.discipline_id!=q.discipline_id))
      OR (q.subtopic_id IS NOT NULL AND (s.id IS NULL OR q.topic_id IS NULL OR s.topic_id!=q.topic_id OR q.subtopic IS NOT s.name))`), []);
  };
  async function seed() {
    beforeBatch = undefined; failRead = false; failResponse = false; transport = null; batches.length = 0;
    await run("DROP TRIGGER IF EXISTS audit_failure");
    for (const table of ["question_transcription_audits", "simulation_questions", "simulations", "question_options", "attempts", "question_review_marks", "questions", "subtopics", "topics", "disciplines"]) await run(`DELETE FROM ${table}`);
    await run("DELETE FROM sqlite_sequence WHERE name IN ('topics','subtopics','questions','disciplines','simulations')");
    for (const [id, name] of [[1, "Língua Portuguesa"], [2, "Matemática"], [3, "Informática"]] as const) await run("INSERT INTO disciplines(id,name,slug,normalized_name) VALUES(?,?,?,?)", id, name, `local-${id}`, norm(name));
    for (const [id, disc, name] of [[10, 1, "Interpretação textual"], [11, 1, "Concordância"], [20, 2, "Porcentagem e juros"]] as const) await run("INSERT INTO topics(id,discipline_id,name,normalized_name) VALUES(?,?,?,?)", id, disc, name, norm(name));
    for (const [id, topic, name] of [[100, 10, "Compreensão"], [101, 10, "Tipologia textual"], [110, 11, "Concordância verbal"], [200, 20, "Porcentagem"]] as const) await run("INSERT INTO subtopics(id,topic_id,name,normalized_name) VALUES(?,?,?,?)", id, topic, name, norm(name));
    for (const id of [1, 2]) {
      await run("INSERT INTO questions(id,statement,discipline_id,topic_id,subtopic_id,subtopic,classification_method,classification_confidence,classification_review_required,answer_key,comment) VALUES(?,'Porcentagem juros',1,10,100,'Compreensão','Automática','Média',1,'A','Comentário preservado')", id);
      for (const [label, position] of [["A", 0], ["B", 1]] as const) await run("INSERT INTO question_options(question_id,label,content,position) VALUES(?,?,?,?)", id, label, "Alternativa local", position);
    }
  }
  const savedError = console.error;
  console.error = () => {}; // Expected injected errors only; every HTTP result is asserted.
  t.after(() => { console.error = savedError; });
  const scenario = (name: string, fn: () => Promise<void>) => t.test(name, async () => { await seed(); await fn(); });
  const failure = "CREATE TRIGGER audit_failure BEFORE UPDATE ON questions WHEN NEW.id=2 BEGIN SELECT RAISE(ABORT,'AUDIT second row failure'); END";

  await scenario("9A-01 changes the subject and resolves the final subtopic", async () => {
    assert.equal((await call(apply({ disciplineId: 2, topicName: "Porcentagem e juros", subtopic: "Porcentagem" }))).status, 200);
    const q = await first(); assert.deepEqual([q.discipline_id, q.topic_id, q.subtopic_id, q.subtopic], [2, 20, 200, "Porcentagem"]); await integrity();
  });
  await scenario("9A-02 changes the topic within the same subject", async () => {
    assert.equal((await call(apply({ topicName: "Concordância", subtopic: "Concordância verbal" }))).status, 200); assert.equal((await first()).subtopic_id, 110); await integrity();
  });
  await scenario("9A-03 resolves text and ignores legacy extra IDs", async () => {
    assert.equal((await call(apply({ subtopic: " tipologia TEXTUAL ", subtopicId: 100, topicId: 20 }))).status, 200);
    assert.deepEqual([(await first()).subtopic_id, (await first()).subtopic], [101, "Tipologia textual"]); await integrity();
  });
  await scenario("9A-04 an explicit removal clears ID and text", async () => {
    assert.equal((await call(apply({ subtopic: " " }))).status, 200); assert.deepEqual([(await first()).subtopic_id, (await first()).subtopic], [null, null]);
  });
  await scenario("9A-05 nonexistent text is rejected without writes", async () => {
    const before = await snapshot(), result = await call(apply({ subtopic: "Inexistente" })); assert.equal(result.status, 400); assert.match(String(result.body.error), /editor da questão/); assert.deepEqual(await snapshot(), before); assert.equal((await all("SELECT id FROM subtopics")).length, 4);
  });
  await scenario("9A-06 removing topic and subtopic clears both links", async () => {
    assert.equal((await call(apply({ topicName: "", subtopic: "" }))).status, 200); assert.deepEqual([(await first()).topic_id, (await first()).subtopic_id, (await first()).subtopic], [null, null, null]);
  });
  await scenario("9A-07 a heterogeneous batch deduplicates and replaces every old ID", async () => {
    await run("UPDATE questions SET topic_id=11,subtopic_id=110,subtopic='Concordância verbal',classification_method='Manual' WHERE id=2");
    const result = await call(apply({ action: "batch-apply", ids: [1, 2, 2, 0, -1, "invalid"], disciplineId: 2, topicName: "Porcentagem e juros", subtopic: "Porcentagem" }));
    assert.equal(result.status, 200); assert.deepEqual(result.body.updatedIds, [1, 2]); assert.equal(result.body.updated, 2); assert.deepEqual((await snapshot()).map((q) => q.subtopic_id), [200, 200]); await integrity();
  });
  await scenario("9A-08 confirming a valid chain changes neither parents nor text", async () => {
    const q = await first(); const result = await call({ action: "confirm", ids: [1] }); assert.equal(result.status, 200);
    for (const key of ["discipline_id", "topic_id", "subtopic_id", "subtopic"]) assert.equal((await first())[key], q[key]); assert.equal((await first()).classification_review_required, 0);
  });
  await scenario("9A-09 confirming an invalid chain rejects and keeps the pending item", async () => {
    await run("UPDATE questions SET discipline_id=2,topic_id=20 WHERE id=1"); const before = await snapshot(); const result = await call({ action: "confirm", ids: [1, 2] });
    assert.equal(result.status, 400); assert.equal((result.body.issues as Array<{ id: number }>)[0].id, 1); assert.deepEqual(await snapshot(), before);
  });
  await scenario("9A-10 confirming excludes Manual from the eligible unit", async () => {
    await run("UPDATE questions SET classification_method='Manual',topic_id=NULL WHERE id=1"); const q = await first(); const result = await call({ action: "confirm", ids: [1, 2] });
    assert.equal(result.status, 200); assert.deepEqual(result.body.skippedIds, [1]); assert.deepEqual(result.body.updatedIds, [2]); assert.deepEqual(await first(), q);
  });
  await scenario("9A-11 automatic reaches outside the queue and resolves the final ID", async () => {
    await run("UPDATE questions SET classification_review_required=0 WHERE id=2"); const result = await call({ action: "reclassify-automatic", ids: [1] });
    assert.equal(result.status, 200); assert.equal(result.body.updated, 2); assert.deepEqual((await snapshot()).map((q) => q.subtopic_id), [200, 200]); await integrity();
  });
  await scenario("9A-12 automatic without a match preserves the chain and marks for review", async () => {
    await run("UPDATE questions SET statement='Texto sem termos classificadores' WHERE id=1"); const result = await call({ action: "reclassify-automatic" }); assert.equal(result.status, 200);
    const q = await first(); assert.deepEqual([q.discipline_id, q.topic_id, q.subtopic_id, q.subtopic, q.classification_confidence, q.classification_review_required], [1, 10, 100, "Compreensão", "Baixa", 1]);
  });
  await scenario("9A-13 a missing suggested subject does not change parents", async () => {
    await run("UPDATE disciplines SET name='Nome renomeado' WHERE id=2"); assert.equal((await call({ action: "reclassify-automatic" })).status, 200); assert.equal((await first()).discipline_id, 1);
  });
  await scenario("9A-14 an explicit apply can still change Manual", async () => {
    await run("UPDATE questions SET classification_method='Manual' WHERE id=1"); assert.equal((await call(apply())).status, 200); assert.equal((await first()).classification_method, "Confirmada manualmente");
  });
  await scenario("9A-15 a new link with an inactive subject/topic is rejected", async () => {
    const before = await snapshot(); await run("UPDATE disciplines SET active=0 WHERE id=2"); assert.equal((await call(apply({ disciplineId: 2 }))).status, 400);
    await run("UPDATE topics SET active=0 WHERE id=10"); assert.equal((await call(apply())).status, 400); assert.deepEqual(await snapshot(), before);
  });
  await scenario("9A-16 invalid and nonexistent IDs reject without silent success", async () => {
    const before = await snapshot(); for (const [body, status] of [[apply({ ids: [] }), 400], [apply({ disciplineId: 999 }), 404], [apply({ classificationConfidence: "Inválida" }), 400], [apply({ disciplineId: "inválida" }), 400], [apply({ ids: [1, 999] }), 404]] as const) assert.equal((await call(body)).status, status); assert.deepEqual(await snapshot(), before);
  });
  await scenario("9A-17 non-text types still handle absence and clear children", async () => {
    assert.equal((await call({ action: "update-one", ids: [1], disciplineId: 1, topicName: 42, subtopic: {} })).status, 200); const q = await first(); assert.deepEqual([q.topic_id, q.subtopic_id, q.subtopic, q.classification_confidence], [null, null, null, "Alta"]);
  });
  await scenario("9A-18 a batch failure rolls back questions AND topic creation", async () => {
    const before = await snapshot(); await run(failure); const result = await call(apply({ action: "batch-apply", ids: [1, 2], topicName: "Novo assunto local", subtopic: "" }));
    assert.equal(result.status, 500); assert.equal(result.body.commitState, "rolled_back"); assert.deepEqual(await snapshot(), before); assert.deepEqual(await all("SELECT id FROM topics WHERE name='Novo assunto local'"), []);
  });
  await scenario("9A-19 confirmation rolls back fully on an SQL failure", async () => {
    const before = await snapshot(); await run(failure); assert.equal((await call({ action: "confirm", ids: [1, 2] })).status, 500); assert.deepEqual(await snapshot(), before);
  });
  await scenario("9A-20 automatic does not persist the first question if the second fails", async () => {
    await run("UPDATE questions SET statement='Funções' WHERE id=1"); const before = await snapshot(); await run(failure); const result = await call({ action: "reclassify-automatic" });
    assert.equal(result.status, 500); assert.deepEqual(await snapshot(), before); assert.deepEqual(await all("SELECT id FROM topics WHERE name='Funções'"), []);
  });
  await scenario("9A-21 reading the queue is part of the transaction; a failure rolls back", async () => {
    const before = await snapshot(); failRead = true; const result = await call(apply({ topicName: "Novo assunto local", subtopic: "" })); assert.equal(result.status, 500); assert.equal(result.body.commitState, "rolled_back"); assert.deepEqual(await snapshot(), before); assert.equal((await all("SELECT id FROM topics")).length, 3);
  });
  await scenario("9A-22 Bank and the shared Practice contract filter by the final ID", async () => {
    await run("DELETE FROM questions WHERE id=2"); assert.equal((await call(apply({ subtopic: "Tipologia textual" }))).status, 200);
    const counts = []; for (const sub of [100, 101]) { const response = await bank.GET(request(undefined, `https://isolated.invalid/api/questions?disciplineIds=1&topicIds=10&subtopicIds=${sub}&count=1`, "GET")); assert.equal(response.status, 200); counts.push((await response.json() as {total:number}).total); } assert.deepEqual(counts, [0, 1]);
  });
  await scenario("9A-23 a custom Mock exam selects the new ID and excludes the old one", async () => {
    await run("DELETE FROM questions WHERE id=2"); await call(apply({ subtopic: "Tipologia textual" })); const statuses = [];
    for (const subtopicId of [100, 101]) { const response = await simulations.POST(request({ mode: "custom", allocations: [{ disciplineId: 1, topicId: 10, subtopicId, quantity: 1 }], filters: { sourceMode: "all" } }, "https://isolated.invalid/api/simulations", "POST")); statuses.push(response.status); } assert.deepEqual(statuses, [409, 201]);
  });
  await scenario("9A-24 automatic protects Manual and Confirmada manualmente", async () => {
    await run("UPDATE questions SET classification_method=CASE id WHEN 1 THEN 'Manual' ELSE 'Confirmada manualmente' END"); const before = await snapshot(); const result = await call({ action: "reclassify-automatic" }); assert.equal(result.status, 200); assert.equal(result.body.updated, 0); assert.deepEqual(await snapshot(), before);
  });
  await scenario("9A-25 update-one preserves multiple-ID compatibility", async () => {
    const result = await call(apply({ ids: [1, 2], subtopic: "" })); assert.equal(result.status, 200); assert.deepEqual(result.body.updatedIds, [1, 2]); assert.deepEqual((await snapshot()).map((q) => q.subtopic_id), [null, null]);
  });
  await scenario("9A-26 a new topic does not create a subtopic implicitly", async () => {
    const before = await snapshot(); assert.equal((await call(apply({ topicName: "Novo assunto local", subtopic: "Novo subassunto" }))).status, 400); assert.deepEqual(await snapshot(), before); assert.equal((await all("SELECT id FROM topics")).length, 3);
    assert.equal((await call(apply({ topicName: "Novo assunto local", subtopic: "" }))).status, 200); assert.equal((await all("SELECT id FROM topics")).length, 4); assert.equal((await first()).subtopic_id, null);
  });
  await scenario("9A-27 the administrative impact no longer includes the previous subject", async () => {
    await run("DELETE FROM questions WHERE id=2"); await call(apply({ disciplineId: 2, topicName: "Porcentagem e juros", subtopic: "Porcentagem" })); const impact = await entityImpact("discipline", 1); assert.equal(impact.dependencies.some((d) => d.label === "Questões"), false);
  });
  await scenario("9A-28 automatic without a subtopic clears the previous ID", async () => {
    await run("UPDATE questions SET statement='Funções' WHERE id=1"); assert.equal((await call({ action: "reclassify-automatic" })).status, 200); assert.deepEqual([(await first()).subtopic_id, (await first()).subtopic], [null, null]); await integrity();
  });
  await scenario("9A-29 a null previous ID is resolved when an existing subtopic is given", async () => {
    await run("UPDATE questions SET subtopic_id=NULL,subtopic=NULL WHERE id=1"); assert.equal((await call(apply({ subtopic: "Tipologia textual" }))).status, 200); assert.equal((await first()).subtopic_id, 101);
  });
  await scenario("9A-30 a topic creation failure does not change questions", async () => {
    const before = await snapshot(); await run("CREATE TRIGGER audit_failure BEFORE INSERT ON topics BEGIN SELECT RAISE(ABORT,'AUDIT topic insertion failure'); END"); assert.equal((await call(apply({ topicName: "Novo assunto local", subtopic: "" }))).status, 500); assert.deepEqual(await snapshot(), before);
  });
  await scenario("9A-31 there is no normalization before an error, GET or legacy resolution", async () => {
    await run("UPDATE topics SET normalized_name='' WHERE id=10"); assert.equal((await call(apply({ classificationConfidence: "Inválida" }))).status, 400); assert.equal((await handler.GET()).status, 200);
    assert.equal((await call(apply())).status, 200); assert.equal((await all("SELECT normalized_name FROM topics WHERE id=10"))[0].normalized_name, ""); assert.equal((await all("SELECT id FROM topics")).length, 3);
  });

  await scenario("The guard aborts even when a concurrent DELETE leaves zero rows", async () => {
    beforeBatch = () => run("DELETE FROM questions WHERE id=1").then(() => {}); const result = await call(apply({ topicName: "Novo assunto local", subtopic: "" })); assert.equal(result.status, 409); assert.equal(result.body.commitState, "rolled_back"); assert.equal((await all("SELECT id FROM topics")).length, 3); assert.deepEqual((await snapshot()).map((q) => q.id), [2]);
  });
  await scenario("Concurrency: a new topic with the same name rejects a stale plan without duplicating", async () => {
    beforeBatch = () => run("INSERT INTO topics(discipline_id,name,normalized_name) VALUES(1,'Novo assunto local','novo assunto local')").then(() => {});
    const before = await snapshot(); assert.equal((await call(apply({ topicName: "Novo assunto local", subtopic: "" }))).status, 409); assert.deepEqual(await snapshot(), before); assert.equal((await all("SELECT id FROM topics WHERE name='Novo assunto local'")).length, 1);
  });
  await scenario("Concurrency: the subtopic parent changes before the save", async () => {
    beforeBatch = () => run("UPDATE subtopics SET topic_id=11 WHERE id=101").then(() => {}); const before = await snapshot(); assert.equal((await call(apply({ subtopic: "Tipologia textual" }))).status, 409); assert.deepEqual(await snapshot(), before);
  });
  await scenario("Concurrency: the Automatic method becomes Manual during planning", async () => {
    beforeBatch = () => run("UPDATE questions SET classification_method='Manual' WHERE id=1").then(() => {}); const result = await call({ action: "reclassify-automatic" }); assert.equal(result.status, 409); assert.equal((await first()).classification_method, "Manual"); assert.equal((await first()).subtopic_id, 100);
  });
  await scenario("Concurrency: the automatic statement changes before the save", async () => {
    beforeBatch = () => run("UPDATE questions SET statement='Funções' WHERE id=1").then(() => {}); const result = await call({ action: "reclassify-automatic" }); assert.equal(result.status, 409); assert.equal((await first()).subtopic_id, 100);
  });
  await scenario("The final guard detects an ignored UPDATE and rolls back the topic too", async () => {
    await run("CREATE TRIGGER audit_failure BEFORE UPDATE ON questions WHEN NEW.id=2 BEGIN SELECT RAISE(IGNORE); END"); const before = await snapshot(); const result = await call(apply({ ids: [1, 2], topicName: "Novo assunto local", subtopic: "" })); assert.equal(result.status, 409); assert.deepEqual(await snapshot(), before); assert.equal((await all("SELECT id FROM topics")).length, 3);
  });
  await scenario("The final guard rejects a hierarchy mutation inside the batch", async () => {
    await run("CREATE TRIGGER audit_failure AFTER UPDATE ON questions WHEN NEW.id=1 BEGIN UPDATE subtopics SET topic_id=11 WHERE id=101; END"); const before = await snapshot(); assert.equal((await call(apply({ subtopic: "Tipologia textual" }))).status, 409); assert.deepEqual(await snapshot(), before); assert.equal((await all("SELECT topic_id FROM subtopics WHERE id=101"))[0].topic_id, 10);
  });
  await scenario("changes() inside the transaction detects IGNORE even when the final state is already equal", async () => {
    await run("UPDATE questions SET classification_method='Confirmada manualmente',classification_confidence='Alta',classification_review_required=0 WHERE id=1");
    await run("CREATE TRIGGER audit_failure BEFORE UPDATE ON questions WHEN NEW.id=1 BEGIN SELECT RAISE(IGNORE); END");
    const before=await snapshot();const result=await call(apply());assert.equal(result.status,409);assert.equal(result.body.commitState,"rolled_back");assert.deepEqual(await snapshot(),before);
  });
  await scenario("Equal names in different parents are resolved by the final parent", async () => {
    await run("INSERT INTO topics(id,discipline_id,name,normalized_name) VALUES(30,2,'Interpretação textual','interpretacao textual')"); await run("INSERT INTO subtopics(id,topic_id,name,normalized_name) VALUES(300,30,'Compreensão','compreensao')");
    assert.equal((await call(apply({ disciplineId: 2 }))).status, 200); assert.deepEqual([(await first()).topic_id, (await first()).subtopic_id], [30, 300]);
  });
  await scenario("A normalized duplicate in the same parent is not chosen arbitrarily", async () => {
    await run("INSERT INTO topics(discipline_id,name,normalized_name) VALUES(1,'INTERPRETAÇÃO TEXTUAL','interpretacao textual')"); const before = await snapshot(); assert.equal((await call(apply())).status, 400); assert.deepEqual(await snapshot(), before);
  });
  await scenario("Confirming unresolved or non-canonical text does not infer a link", async () => {
    await run("UPDATE questions SET subtopic_id=NULL WHERE id=1"); assert.equal((await call({ action: "confirm", ids: [1, 2] })).status, 400); assert.equal((await snapshot())[1].classification_review_required, 1);
    await run("UPDATE questions SET subtopic_id=100,subtopic='compreensao' WHERE id=1"); assert.equal((await call({ action: "confirm", ids: [1] })).status, 400);
  });
  await scenario("Confirming a valid inactive historical link preserves the chain", async () => {
    await run("UPDATE disciplines SET active=0 WHERE id=1"); assert.equal((await call({ action: "confirm", ids: [1] })).status, 200); assert.equal((await first()).subtopic_id, 100);
  });
  await scenario("An inactive subtopic rejects a manual application", async () => {
    await run("UPDATE subtopics SET active=0 WHERE id=100"); assert.equal((await call(apply())).status, 400);
  });
  await scenario("An unresolved automatic keeps a pending suggestion without the old ID", async () => {
    await run("DELETE FROM subtopics WHERE id=200"); const result = await call({ action: "reclassify-automatic" }); assert.equal(result.status, 200);
    const q = await first(); assert.deepEqual([q.discipline_id, q.topic_id, q.subtopic_id, q.subtopic, q.classification_review_required], [2, 20, null, "Porcentagem", 1]); assert.equal((result.body.unresolved as unknown[]).length, 2); assert.equal((await call({ action: "confirm", ids: [1] })).status, 400);
  });
  await scenario("Automatic does not create a topic only for an unresolved suggestion", async () => {
    await run("UPDATE questions SET statement='Hardware software' WHERE id=1"); const result = await call({ action: "reclassify-automatic" }); assert.equal(result.status, 200); assert.equal((await first()).topic_id, null); assert.equal((await first()).subtopic_id, null); assert.equal((await first()).classification_review_required, 1); assert.equal((await all("SELECT id FROM topics")).length, 3);
  });
  await scenario("A failure building the response after commit reports the confirmed state", async () => {
    failResponse = true; const result = await call(apply({ subtopic: "Tipologia textual" })); assert.equal(result.status, 503); assert.equal(result.body.commitState, "committed"); assert.deepEqual(result.body.updatedIds, [1]); assert.equal((await first()).subtopic_id, 101);
  });
  for (const at of ["before", "after"] as const) await scenario(`Transport failure ${at}: does not assume missing persistence`, async () => {
    transport = at; const result = await call(apply({ subtopic: "Tipologia textual" })); assert.equal(result.status, 503); assert.equal(result.body.commitState, "unknown"); assert.equal((await first()).subtopic_id, at === "before" ? 100 : 101);
  });
  await scenario("Automatic above 500 pending items is a single global unit", async () => {
    await run("WITH RECURSIVE n(id) AS (SELECT 3 UNION ALL SELECT id+1 FROM n WHERE id<603) INSERT INTO questions(id,statement,discipline_id,topic_id,subtopic_id,subtopic,classification_method,classification_review_required) SELECT id,'Porcentagem juros',1,10,100,'Compreensão','Automática',0 FROM n");
    const result = await call({ action: "reclassify-automatic" }); assert.equal(result.status, 200); assert.equal(result.body.updated, 603); assert.equal((result.body.updatedIds as number[]).length, 603); assert.equal(batches.filter((b) => b.some((s) => s.includes("AS classification_guard"))).length, 1); await integrity();
  });
  await scenario("Consumers: import and creation accept the final chain", async () => {
    await call(apply({ disciplineId: 2, topicName: "Porcentagem e juros", subtopic: "Porcentagem" }));
    const resolved = await resolveImportEntities({ disciplineId: 2, topicId: 20, topicName: "Porcentagem e juros", subtopicId: 200, subtopic: "Porcentagem" }, {}); assert.equal(resolved.error, null); assert.equal(resolved.values.subtopicId, 200);
    const response = await bank.POST(request({ statement: "Questão criada no fixture", disciplineId: 2, topicId: 20, topicName: "Porcentagem e juros", subtopicId: 200, subtopic: "Porcentagem", answerKey: "A", options: [{ label: "A", content: "Sim" }, { label: "B", content: "Não" }] }, "https://isolated.invalid/api/questions", "POST")); assert.equal(response.status, 201); await integrity();
  });
  await scenario("Study content, options and comment do not change", async () => {
    const before = await snapshot(), options = await all("SELECT * FROM question_options ORDER BY id"); await call(apply({ disciplineId: 2, topicName: "Porcentagem e juros", subtopic: "Porcentagem" }));
    for (const key of ["statement", "answer_key", "comment", "base_text_id"]) assert.equal((await first())[key], before[0][key]); assert.deepEqual(await all("SELECT * FROM question_options ORDER BY id"), options); assert.deepEqual((await snapshot())[1], before[1]);
  });
  await scenario("HTTP: invalid JSON and an unknown action start no write", async () => {
    const result = await handler.PATCH(new Request("https://isolated.invalid", { method: "PATCH", body: "{" }) as NextRequest); assert.equal(result.status, 400); assert.equal((await call({ action: "unknown", ids: [1] })).status, 400);
  });
});
