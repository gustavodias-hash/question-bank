// Check of the public pages, scheduled by .github/workflows/monitor.yml.
// usage: node scripts/monitor.mjs <site url>
// Fails when an answer is not the expected one or when the p95 passes 1 s.
// One demo sign-in per run (the limit is 5 per minute per IP) and about 50 requests in total.
const base = new URL(process.argv[2] ?? "").origin;
const LIMIT_MS = 1000;
const ROUNDS = 5;
const DEMO_PAGES = ["/", "/practice", "/mock-exams", "/notebook", "/review", "/bank", "/history", "/analytics"];
const problems = [];
const times = [];

async function request(path, init = {}, expected = 200) {
  const started = performance.now();
  try {
    const response = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(15_000), ...init });
    await response.arrayBuffer();
    const ms = performance.now() - started;
    if (response.status !== expected) problems.push(`${init.method ?? "GET"} ${path}: ${response.status}, expected ${expected}`);
    return { response, ms };
  } catch (error) {
    problems.push(`${init.method ?? "GET"} ${path}: ${error.name}`);
    return { ms: performance.now() - started };
  }
}

const login = await request("/auth/demo", { method: "POST", headers: { origin: base } }, 303);
const cookie = login.response?.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ") ?? "";
for (let round = 0; round < ROUNDS; round++) {
  for (const path of ["/auth/login", ...(cookie ? DEMO_PAGES : [])]) {
    times.push({ path, ms: (await request(path, path === "/auth/login" ? {} : { headers: { cookie } })).ms });
  }
}

const percentile = (values, share) => values.toSorted((a, b) => a - b)[Math.max(0, Math.ceil(values.length * share) - 1)];
const p95 = percentile(times.map((entry) => entry.ms), 0.95);
for (const path of new Set(times.map((entry) => entry.path))) {
  const own = times.filter((entry) => entry.path === path).map((entry) => entry.ms);
  console.log(`${path.padEnd(14)} median ${Math.round(percentile(own, 0.5))} ms, max ${Math.round(Math.max(...own))} ms`);
}
console.log(`p95 ${Math.round(p95)} ms over ${times.length} requests (limit ${LIMIT_MS} ms)`);
if (p95 > LIMIT_MS) problems.push(`p95 of ${Math.round(p95)} ms is above ${LIMIT_MS} ms`);
for (const problem of problems) console.error(`::error::${problem}`);
process.exitCode = problems.length ? 1 : 0;
