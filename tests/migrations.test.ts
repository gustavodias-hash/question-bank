import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

// D1 ignores PRAGMA foreign_keys=OFF, so dropping a parent table deletes its child rows without an error.
test("Migrations: no migration drops a table", () => {
  const migrations = readdirSync("drizzle").filter((name) => name.endsWith(".sql")).sort();
  assert.ok(migrations.length > 0, "no migration found in drizzle/");
  const offenders = migrations.filter((name) => /\bDROP\s+TABLE\b/i.test(readFileSync(`drizzle/${name}`, "utf8")));
  assert.deepEqual(offenders, [], "a migration has DROP TABLE: do not apply it, see the migration rule in CLAUDE.md");
});
