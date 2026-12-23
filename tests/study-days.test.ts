import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { fixture } from "./helpers/api-routes.ts";
import { demoDashboard, demoReviewItems, demoStatistics, demoView } from "../lib/demo/workspace.ts";
import { createDemoState, sqlToMs, type DemoState } from "../lib/demo/state.ts";
import { DEFAULT_TIME_ZONE, addDays, resolveTimeZone, studyCalendar } from "../lib/time-zone.ts";

// Each answer (UTC, as D1 stores it) with the day on the calendar of the place, worked out by hand.
//   São Paulo: UTC-3 all year, so the day starts at 03:00 UTC.
//   New York 2026: UTC-5 until 8 March, 07:00 UTC; UTC-4 until 1 November, 06:00 UTC; then UTC-5.
//   Kolkata: UTC+5:30, so the day starts at 18:30 UTC of the day before.
const ZONES: Record<string, { now: string; answers: Array<[utc: string, day: string]> }> = {
  "America/Sao_Paulo": {
    now: "2026-11-04 02:59:59", // 3 November, 23:59:59
    answers: [
      ["2026-10-05 02:59:59", "2026-10-04"], ["2026-10-05 03:00:00", "2026-10-05"],
      ["2026-10-28 02:59:59", "2026-10-27"], ["2026-10-28 03:00:00", "2026-10-28"],
      ["2026-11-03 02:59:59", "2026-11-02"], ["2026-11-03 03:00:00", "2026-11-03"], ["2026-11-04 02:59:58", "2026-11-03"],
    ],
  },
  "America/New_York": {
    now: "2026-11-04 04:59:59", // 3 November, 23:59:59, already without daylight time
    answers: [
      ["2026-03-08 04:59:59", "2026-03-07"], ["2026-03-08 05:00:00", "2026-03-08"],
      ["2026-03-09 03:59:59", "2026-03-08"], ["2026-03-09 04:00:00", "2026-03-09"],
      ["2026-10-05 03:59:59", "2026-10-04"], ["2026-10-05 04:00:00", "2026-10-05"],
      ["2026-10-28 03:59:59", "2026-10-27"], ["2026-10-28 04:00:00", "2026-10-28"],
      ["2026-11-01 03:59:59", "2026-10-31"], ["2026-11-01 04:00:00", "2026-11-01"],
      ["2026-11-02 04:59:59", "2026-11-01"], ["2026-11-02 05:00:00", "2026-11-02"],
      ["2026-11-03 04:59:59", "2026-11-02"], ["2026-11-03 05:00:00", "2026-11-03"],
    ],
  },
  "Asia/Kolkata": {
    now: "2026-11-03 18:29:59", // 3 November, 23:59:59
    answers: [
      ["2026-10-04 18:29:59", "2026-10-04"], ["2026-10-04 18:30:00", "2026-10-05"],
      ["2026-10-27 18:29:59", "2026-10-27"], ["2026-10-27 18:30:00", "2026-10-28"],
      ["2026-11-02 18:29:59", "2026-11-02"], ["2026-11-02 18:30:00", "2026-11-03"],
    ],
  },
};
// Today is 3 November in the three places: 7 days start on 28 October and 30 days on 5 October.
const PERIODS = { today: "2026-11-03", "7d": "2026-10-28", "30d": "2026-10-05" };

/** The same answers in the API, over real SQL, and in the demo, both at the same instant. */
function bothSides(t: TestContext, now: string, answers: string[]) {
  t.mock.timers.enable({ apis: ["Date"], now: sqlToMs(now) });
  const api = fixture();
  t.after(() => api.sqlite.close());
  api.sqlite.exec("INSERT INTO disciplines (id,name,slug,normalized_name) VALUES (1,'Local','local','local')");
  const state: DemoState = createDemoState(sqlToMs(now));
  const example = state.attempts[0];
  state.attempts = [];
  const seeds = state.questions.slice(0, answers.length);
  answers.forEach((answeredAt, index) => {
    const id = index + 1;
    api.sqlite.prepare("INSERT INTO questions (id,statement,discipline_id,status,answer_key,source_type) VALUES (?,'Local',1,'Ativa','A','Manual')").run(id);
    api.sqlite.prepare("INSERT INTO attempts (question_id,is_correct,confidence,result,answered_at) VALUES (?,0,'Seguro','ERRO',?)").run(id, answeredAt);
    state.attempts.push({ ...example, id, questionId: seeds[index].id, isCorrect: 0, confidence: "Seguro", result: "ERRO", answeredAt, answeredAtMs: sqlToMs(answeredAt) });
  });
  const view = demoView(state, sqlToMs(now));
  const get = async <T>(route: string, params: URLSearchParams) => {
    const { status, body } = await api.call(`app/api/${route}/route.ts`, "GET", undefined, undefined, `?${params}`);
    assert.equal(status, 200, JSON.stringify(body));
    return body as unknown as T;
  };
  return {
    async statistics(filters: Record<string, string>) {
      const server = await get<ReturnType<typeof demoStatistics>>("statistics", new URLSearchParams(filters));
      return [server, demoStatistics(view, filters)];
    },
    async dashboard(timeZone: string) {
      return [await get<ReturnType<typeof demoDashboard>>("dashboard", new URLSearchParams({ timeZone })), demoDashboard(view, timeZone)];
    },
    async notebook(filters: Record<string, string>) {
      const params = new URLSearchParams(filters);
      return [await get<ReturnType<typeof demoReviewItems>>("review", params), demoReviewItems(view, params)];
    },
  };
}

const perDay = (days: string[]) => [...new Set(days)].sort().map((date) => ({ date, considered: days.filter((day) => day === date).length }));

for (const [timeZone, { now, answers }] of Object.entries(ZONES)) {
  const days = answers.map(([, day]) => day);

  test(`Study days in ${timeZone}: each answer counts on its own day, in the API and in the demo`, async (t) => {
    const sides = bothSides(t, now, answers.map(([utc]) => utc));
    for (const result of await sides.statistics({ period: "all", timeZone })) {
      assert.deepEqual(result.timeline.map(({ date, considered }) => ({ date, considered })), perDay(days));
    }
  });

  test(`Study days in ${timeZone}: the periods and the custom dates start and end at midnight there`, async (t) => {
    const sides = bothSides(t, now, answers.map(([utc]) => utc));
    for (const [period, first] of Object.entries(PERIODS)) {
      const expected = perDay(days.filter((day) => day >= first));
      for (const result of await sides.statistics({ period, timeZone })) {
        assert.deepEqual(result.timeline.map(({ date, considered }) => ({ date, considered })), expected, period);
        assert.equal(result.summary.considered, days.filter((day) => day >= first).length, period);
      }
    }
    for (const { date, considered } of perDay(days)) {
      for (const result of await sides.statistics({ period: "custom", from: date, to: date, timeZone })) assert.equal(result.summary.considered, considered, date);
      for (const result of await sides.notebook({ from: date, to: date, timeZone })) assert.equal(result.total, considered, `notebook, ${date}`);
    }
    for (const result of await sides.dashboard(timeZone)) assert.equal(result.answeredToday, days.filter((day) => day === PERIODS.today).length);
  });
}

test("Study days: a missing or invalid time zone counts as São Paulo", async (t) => {
  const { now, answers } = ZONES["America/Sao_Paulo"];
  const sides = bothSides(t, now, answers.map(([utc]) => utc));
  for (const timeZone of ["", "Mars/Olympus", "+05:30", "America/New_York') --", "A".repeat(65)]) {
    assert.equal(resolveTimeZone(timeZone), DEFAULT_TIME_ZONE, timeZone);
    for (const result of await sides.statistics({ period: "all", timeZone })) assert.deepEqual(result.timeline.map(({ date }) => date), perDay(answers.map(([, day]) => day)).map(({ date }) => date), timeZone);
  }
  assert.equal(resolveTimeZone(null), DEFAULT_TIME_ZONE);
  assert.equal(resolveTimeZone("America/New_York"), "America/New_York");
});

test("Study days: a date that does not exist matches no answer, and the farthest dates do not fail", async (t) => {
  const { now, answers } = ZONES["America/New_York"];
  const sides = bothSides(t, now, answers.map(([utc]) => utc));
  const count = async (from: string, to: string) => (await sides.statistics({ period: "custom", from, to, timeZone: "America/New_York" })).map((result) => result.summary.considered);
  assert.deepEqual(await count("2026-13-40", ""), [0, 0]);
  assert.deepEqual(await count("", "yesterday"), [0, 0]);
  assert.deepEqual(await count("2026-11-03", "2026-10-28"), [0, 0]);
  assert.deepEqual(await count("0001-01-01", "9999-12-31"), [answers.length, answers.length]);
});

test("Study days: where the clock changes at midnight, the day starts at 1:00", () => {
  // Cairo goes from UTC+2 to UTC+3 on 24 April 2026 at 0:00, so 0:00 to 0:59 does not exist.
  const cairo = studyCalendar("Africa/Cairo");
  assert.equal(new Date(cairo.startOf("2026-04-24")).toISOString(), "2026-04-23T22:00:00.000Z");
  assert.equal(new Date(cairo.startOf("2026-04-25")).toISOString(), "2026-04-24T21:00:00.000Z");
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
  assert.equal(addDays("2026-01-01", -1), "2025-12-31");
});
