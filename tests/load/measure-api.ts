// Queries, time and query plans of the API routes on a large local data set.
//   node --experimental-strip-types tests/load/measure-api.ts            queries and time per route
//   node --experimental-strip-types tests/load/measure-api.ts --plans    plus every full scan or sort
// Everything is local and disposable: node:sqlite in memory for the counts and the plans, and the
// built API Worker (node worker/build.mjs) in Miniflare, with its own D1, for the times.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fixture } from "../helpers/api-routes.ts";
import { createMiniflare } from "../helpers/miniflare.ts";
import { LARGE_BANK, studyDataSql } from "../helpers/study-data.ts";

type Route = { name: string; file: string; path: string; method?: string; id?: number; query?: string; body?: unknown };
const all = "&disciplineIds=";
const queue = Array.from({ length: 20 }, (_, index) => index * 7 + 1).join(",");
export const ROUTES: Route[] = [
  { name: "Dashboard", file: "dashboard", path: "dashboard" },
  { name: "Catalog (meta)", file: "meta", path: "meta" },
  { name: "Bank, page 1", file: "questions", path: "questions", query: "?page=1&pageSize=25" },
  { name: "Bank, last page", file: "questions", path: "questions", query: "?page=120&pageSize=25" },
  { name: "Bank, text search", file: "questions", path: "questions", query: "?page=1&pageSize=25&q=enunciado%20299" },
  { name: "Question", file: "questions/[id]", path: "questions/1200", id: 1200 },
  { name: "Practice, available", file: "questions", path: "questions", query: `?random=1&count=1${all}` },
  { name: "Practice, start", file: "questions", path: "questions", query: `?random=1&session=1&quantity=20${all}` },
  { name: "Practice, one question", file: "questions", path: "questions", query: `?random=1&ids=${queue}${all}` },
  { name: "Practice, ten questions", file: "questions", path: "questions", query: `?random=1&batch=1&pageSize=10&ids=${queue}${all}` },
  { name: "Practice, answer", file: "attempts", path: "attempts", method: "POST", body: { questionId: 1200, selectedOption: "A", confidence: "Seguro" } },
  { name: "History, page 1", file: "attempts", path: "attempts", query: "?limit=100&offset=0" },
  { name: "History, by subject", file: "attempts", path: "attempts", query: "?limit=100&offset=0&disciplineId=2" },
  { name: "Review and notebook", file: "review", path: "review", query: "?limit=250" },
  { name: "Mark for review", file: "review", path: "review", method: "POST", body: { questionId: 1201, marked: true } },
  { name: "Analytics, 30 days", file: "statistics", path: "statistics", query: "?period=30d&sourceType=Todas" },
  { name: "Analytics, all", file: "statistics", path: "statistics", query: "?period=all&sourceType=Todas" },
  { name: "Mock exams, list", file: "simulations", path: "simulations", query: "?limit=21&offset=0" },
  { name: "Mock exam", file: "simulations/[id]", path: "simulations/7", id: 7 },
  { name: "Mock exam, automatic", file: "simulations", path: "simulations", method: "POST", body: { mode: "automatic", quantity: 30, filters: { sourceMode: "all" } } },
  { name: "Mock exam, answer", file: "simulations/[id]", path: "simulations/10", id: 10, method: "PATCH", body: { action: "answer", simulationQuestionId: 271, selectedOption: "B", confidence: "Seguro", position: 0 } },
  { name: "Imports, list", file: "imports", path: "imports" },
  { name: "Import", file: "imports/[id]", path: "imports/3", id: 3 },
  { name: "Classification queue", file: "classifications", path: "classifications" },
  { name: "Passages, list", file: "base-texts", path: "base-texts", query: "?summary=1&page=1" },
  { name: "Settings", file: "settings/entities", path: "settings/entities" },
  { name: "Sign-in history", file: "access-log", path: "access-log" },
];

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function main() {
  const worker = resolve("worker/dist/index.js");
  if (!existsSync(worker)) throw new Error("Build the API Worker first: node worker/build.mjs");
  const memory = fixture();
  for (const sql of studyDataSql(LARGE_BANK)) memory.sqlite.exec(sql);

  const secret = "only-local-measure-secret";
  const local = createMiniflare({ modules: true, scriptPath: worker, compatibilityDate: "2026-05-22", cf: false, d1Databases: { DB: "measure" }, r2Buckets: { MEDIA: "measure" }, bindings: { API_SHARED_SECRET: secret } });
  try {
    const db = await local.getD1Database("DB") as D1Database;
    const migrations = readdirSync("drizzle").filter((name) => name.endsWith(".sql")).sort()
      .flatMap((name) => readFileSync(`drizzle/${name}`, "utf8").split("--> statement-breakpoint")).map((sql) => sql.trim()).filter(Boolean);
    for (const sql of [...migrations, ...studyDataSql(LARGE_BANK)]) await db.prepare(sql).run();

    const rows = [];
    for (const route of ROUTES) {
      const method = route.method ?? "GET";
      const counted = await memory.call(`app/api/${route.file}/route.ts`, method, route.body, route.id, route.query);
      if (counted.status >= 400) throw new Error(`${route.name}: ${counted.status} ${JSON.stringify(counted.body)}`);
      // Rows read are what the D1 Free plan limits (5 million a day), and they do not depend on CPU load.
      let rowsRead = 0;
      for (const { sql, args } of counted.statements) {
        if (/^\s*(SELECT|WITH)/i.test(sql)) rowsRead += (await db.prepare(sql).bind(...args).all()).meta.rows_read;
      }
      const times: number[] = [];
      let bytes = 0;
      // The first two calls warm the isolate and SQLite's cache and are not counted.
      for (let run = 0; run < 9; run++) {
        const started = performance.now();
        const response = await local.dispatchFetch(`http://localhost/v1/${route.path}${route.query ?? ""}`, {
          method, headers: { authorization: `Bearer ${secret}`, ...(route.body ? { "content-type": "application/json" } : {}) },
          ...(route.body ? { body: JSON.stringify(route.body) } : {}),
        });
        bytes = (await response.arrayBuffer()).byteLength;
        if (!response.ok) throw new Error(`${route.name}: HTTP ${response.status}`);
        if (run > 1) times.push(performance.now() - started);
      }
      rows.push({ route: route.name, "D1 queries": counted.d1Queries, statements: counted.queries, "rows read": rowsRead, "median ms": Number(median(times).toFixed(1)), "max ms": Number(Math.max(...times).toFixed(1)), KB: Math.round(bytes / 1024) });
      if (process.argv.includes("--plans")) {
        for (const { sql, args } of counted.statements) {
          const plan = memory.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args as []) as Array<{ detail: string }>;
          const costly = plan.map((step) => step.detail).filter((detail) => /^SCAN (?!json_each|\(|recent_two)|TEMP B-TREE/.test(detail));
          if (!costly.length) continue;
          const started = performance.now();
          if (/^\s*(SELECT|WITH)/i.test(sql)) memory.sqlite.prepare(sql).all(...args as []);
          console.log(`${route.name} | ${(performance.now() - started).toFixed(1)} ms | ${sql.replace(/\s+/g, " ").trim().slice(0, 90)}…\n    ${costly.join("\n    ")}`);
        }
      }
    }
    console.table(rows);
  } finally {
    await local.dispose();
    memory.sqlite.close();
  }
}

if (process.argv[1]?.endsWith("measure-api.ts")) await main();
