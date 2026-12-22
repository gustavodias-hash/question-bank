// Copies the D1 database and the R2 images to backups/<date>/ (ignored by Git) and checks the copy.
// usage: node scripts/backup.mjs --remote    (PRODUCTION, read only; D1 answers nothing else while it exports)
//        node scripts/backup.mjs --local     (rehearsal with Wrangler's default local state, worker/.wrangler/state)
// Restoring is described in docs/infrastructure.md.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const args = process.argv.slice(2);
const target = args.includes("--remote") ? "--remote" : args.includes("--local") ? "--local" : null;
if (!target || (args.includes("--remote") && args.includes("--local"))) {
  console.error("Choose one: --local or --remote.");
  process.exit(2);
}
const config = "worker/wrangler.jsonc";
const bucket = /"bucket_name":\s*"([^"]+)"/.exec(readFileSync(config, "utf8"))[1];
const folder = resolve("backups", `${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}${target}`);
mkdirSync(join(folder, "r2"), { recursive: true });

function wrangler(...command) {
  const run = spawnSync(process.execPath, ["--import", "./scripts/sites-env.mjs", "./node_modules/wrangler/bin/wrangler.js", ...command, "--config", config], { encoding: "utf8", windowsHide: true, timeout: 300_000 });
  if (run.status !== 0) throw new Error(`wrangler ${command.slice(0, 3).join(" ")} failed:\n${run.stderr || run.stdout}`);
}

const dump = join(folder, "d1.sql");
wrangler("d1", "export", "DB", target, "--output", dump, "--skip-confirmation");

// Restore test: the file must load into an empty database.
const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = OFF");
db.exec(readFileSync(dump, "utf8"));
const broken = db.prepare("PRAGMA foreign_key_check").all();
if (broken.length) throw new Error(`The copy has ${broken.length} broken references.`);
const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all().map((row) => row.name);
const rows = Object.fromEntries(tables.map((name) => [name, db.prepare(`SELECT COUNT(*) AS total FROM "${name}"`).get().total]));

const missing = [];
const images = db.prepare("SELECT object_key AS key, size_bytes AS size FROM media_assets").all();
for (const { key, size } of images) {
  const file = join(folder, "r2", key);
  if (!file.startsWith(join(folder, "r2"))) throw new Error("Unexpected object key.");
  mkdirSync(dirname(file), { recursive: true });
  try { wrangler("r2", "object", "get", `${bucket}/${key}`, target, "--file", file); } catch { /* counted below */ }
  if (!existsSync(file) || statSync(file).size !== size) missing.push(key);
}

writeFileSync(join(folder, "summary.json"), `${JSON.stringify({ createdAt: new Date().toISOString(), source: target.slice(2), rows, images: images.length, missing }, null, 2)}\n`);
console.log(`Saved in ${folder}`);
console.log(`${tables.length} tables, ${Object.values(rows).reduce((sum, total) => sum + total, 0)} rows, ${images.length - missing.length} of ${images.length} images.`);
if (missing.length) {
  console.error(`Images missing or with another size: ${missing.length} (see summary.json).`);
  process.exitCode = 1;
}
