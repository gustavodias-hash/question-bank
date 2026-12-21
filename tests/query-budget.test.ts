import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { fixture } from "./helpers/api-routes.ts";
import { studyDataSql, type StudySize } from "./helpers/study-data.ts";
import { ROUTES } from "./load/measure-api.ts";

// D1 runs at most 50 queries per Worker invocation, and each one is a round trip. The budget is the
// number of D1 calls (a db.batch() is one) of each main route. It must not depend on how much data
// there is: a query inside a loop over rows (N+1) grows between the two banks and fails here.
const BUDGET: Record<string, number> = {
  "Dashboard": 2, "Catalog (meta)": 1,
  "Bank, page 1": 2, "Bank, last page": 3, "Bank, text search": 2, "Question": 3,
  "Practice, available": 1, "Practice, start": 1, "Practice, one question": 4, "Practice, ten questions": 3, "Practice, answer": 4,
  "History, page 1": 1, "History, by subject": 1, "Review and notebook": 1, "Mark for review": 2,
  "Analytics, 30 days": 1, "Analytics, all": 1,
  "Mock exams, list": 1, "Mock exam": 3, "Mock exam, automatic": 4, "Mock exam, answer": 4,
  "Imports, list": 1, "Import": 2, "Classification queue": 1, "Passages, list": 2, "Settings": 1, "Sign-in history": 1,
};

const SMALL: StudySize = { disciplines: 2, questions: 1300, attempts: 1500, simulations: 10 };
const LARGE: StudySize = { disciplines: 30, questions: 2600, attempts: 6000, simulations: 60 };

async function countQueries(size: StudySize) {
  const f = fixture();
  try {
    for (const sql of studyDataSql(size)) f.sqlite.exec(sql);
    // The first request of an isolate also normalizes legacy names; only later ones are counted.
    await f.call("app/api/meta/route.ts", "GET");
    const counts = new Map<string, number>();
    for (const route of ROUTES) {
      const result = await f.call(`app/api/${route.file}/route.ts`, route.method ?? "GET", route.body, route.id, route.query);
      assert.ok(result.status < 400, `${route.name}: ${result.status} ${JSON.stringify(result.body)}`);
      counts.set(route.name, result.d1Queries);
    }
    return counts;
  } finally { f.sqlite.close(); }
}

test("Query budget: every main route stays within its number of D1 queries, whatever the size of the bank", async () => {
  const small = await countQueries(SMALL), large = await countQueries(LARGE);
  assert.deepEqual(Object.keys(BUDGET).sort(), ROUTES.map((route) => route.name).sort());
  for (const { name } of ROUTES) {
    assert.ok(large.get(name)! <= BUDGET[name], `${name}: ${large.get(name)} queries, budget ${BUDGET[name]}`);
    assert.equal(large.get(name), small.get(name), `${name}: the number of queries grew with the data (N+1)`);
  }
});

test("Query budget: a selection with many IDs costs the same as one with a single ID", async (t) => {
  const f = fixture(); t.after(() => f.sqlite.close());
  for (const sql of studyDataSql(LARGE)) f.sqlite.exec(sql);
  await f.call("app/api/meta/route.ts", "GET");
  const ids = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
  const count = (disciplines: number, topics: number, subtopics: number) =>
    f.call("app/api/questions/route.ts", "GET", undefined, undefined, `?random=1&count=1&disciplineIds=${ids(disciplines)}&topicIds=${ids(topics)}&subtopicIds=${ids(subtopics)}`);
  const one = await count(30, 1, 0), many = await count(30, 90, 0), all = await count(30, 90, 60);
  assert.deepEqual([one.status, many.status, all.status], [200, 200, 200]);
  assert.equal(many.d1Queries, one.d1Queries);
  assert.equal(all.d1Queries, one.d1Queries + 1);

  // 60 scopes used to need five queries each, far beyond the 50 that D1 allows.
  const custom = await f.call("app/api/simulations/route.ts", "POST", {
    allocations: ids(60).map((topicId) => ({ disciplineId: 1 + topicId % 30, topicId, quantity: 1 })), filters: { sourceMode: "all" },
  });
  assert.equal(custom.status, 201, JSON.stringify(custom.body));
  assert.ok(custom.d1Queries <= 4, `${custom.d1Queries} queries`);
});

test("Query budget: merging a subject with many topics does not query per topic", async (t) => {
  const f = fixture(); t.after(() => f.sqlite.close());
  for (const sql of studyDataSql(SMALL)) f.sqlite.exec(sql);
  f.sqlite.exec("UPDATE topics SET normalized_name='repetido ' || ((id + 1) / 2), name='Repetido ' || ((id + 1) / 2)");
  const merged = await f.call("app/api/settings/entities/route.ts", "PATCH", { kind: "discipline", id: 1, action: "merge", targetId: 2 });
  assert.equal(merged.status, 200, JSON.stringify(merged.body));
  assert.ok(merged.d1Queries <= 4, `${merged.d1Queries} queries`);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM topics").get()?.n, 45);
  assert.equal(f.sqlite.prepare("SELECT COUNT(*) AS n FROM questions q JOIN topics t ON t.id=q.topic_id WHERE q.discipline_id<>t.discipline_id").get()?.n, 0);
  assert.deepEqual(f.sqlite.prepare("PRAGMA foreign_key_check").all(), []);
});

test("SQL in the routes names its columns: no SELECT * and no alias.*", () => {
  const files = ["worker/domain/api", "lib/server"].flatMap((folder) => readdirSync(folder, { recursive: true }).map((name) => `${folder}/${String(name).replaceAll("\\", "/")}`)).filter((name) => name.endsWith(".ts"));
  assert.ok(files.length > 20);
  for (const file of files) assert.doesNotMatch(readFileSync(file, "utf8"), /SELECT\s+(?:DISTINCT\s+)?(?:\w+\.)?\*|,\s*\w+\.\*/i, file);
});
