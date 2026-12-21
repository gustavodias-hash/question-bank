import { getD1 } from "@/db";
import { daysSince, MASTERY_SQL } from "@/lib/study-metrics";
import type {
  StatisticsData,
  StudyMetricSummary,
  TopicPerformance,
} from "@/lib/types";

type StatisticsFilters = {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  sourceType?: string | null;
};

// Counters only: percentages come from them in percentages(), so one grouped query answers
// the subtopic, topic, subject and overall views without scanning the attempts again.
const COUNTERS = {
  considered: "1",
  correct: "a.is_correct = 1",
  errors: "a.is_correct = 0 AND a.confidence != 'Branco'",
  blanks: "a.confidence = 'Branco' OR a.result = 'BRANCO'",
  safeCorrect: "a.is_correct = 1 AND a.confidence = 'Seguro'",
  doubtCorrect: "a.is_correct = 1 AND a.confidence = 'Dúvida'",
  guessCorrect: "a.is_correct = 1 AND a.confidence = 'Chute'",
  doubts: "a.confidence = 'Dúvida'",
  guesses: "a.confidence = 'Chute'",
} as const;
type Counters = Record<keyof typeof COUNTERS, number>;
const counterNames = Object.keys(COUNTERS) as Array<keyof Counters>;
const counterColumns = counterNames.map((name) => `SUM(CASE WHEN ${COUNTERS[name]} THEN 1 ELSE 0 END) AS ${name}`).join(", ");

type Group = Counters & {
  disciplineId: number;
  disciplineName: string;
  topicId: number | null;
  topicName: string | null;
  subtopic: string | null;
  lastAttemptAt: string | null;
};

function number(value: unknown) {
  return Number(value ?? 0);
}

/** Same weights as MASTERY_SQL (1, 0.60 and 0.25), in integers so that the rounding is exact. */
function percentages({ considered, correct, doubtCorrect, guessCorrect }: Counters) {
  if (!considered) return { grossPercent: 0, masteryPercent: 0 };
  const points = 100 * (correct - doubtCorrect - guessCorrect) + 60 * doubtCorrect + 25 * guessCorrect;
  return { grossPercent: Math.round((100 * correct) / considered), masteryPercent: Math.round(points / considered) };
}

function sumCounters(groups: Group[]): StudyMetricSummary {
  const total = Object.fromEntries(counterNames.map((name) => [name, groups.reduce((sum, group) => sum + number(group[name]), 0)])) as Counters;
  return { ...total, ...percentages(total) };
}

/** Joins the groups that share a key, in the order they first appear. */
function performanceBy(groups: Group[], key: (group: Group) => string, labels: (group: Group) => { topicId: number | null; topicName: string; subtopic: string | null }): TopicPerformance[] {
  const buckets = new Map<string, Group[]>();
  for (const group of groups) {
    const bucket = buckets.get(key(group));
    if (bucket) bucket.push(group); else buckets.set(key(group), [group]);
  }
  return [...buckets.values()].map((bucket) => ({
    ...sumCounters(bucket),
    disciplineId: number(bucket[0].disciplineId),
    disciplineName: bucket[0].disciplineName || "Não informada",
    ...labels(bucket[0]),
    lastAttemptAt: bucket.reduce<string | null>((last, group) => (group.lastAttemptAt && (!last || group.lastAttemptAt > last) ? group.lastAttemptAt : last), null),
  }));
}

/**
 * The comparison on answered_at alone is implied by the one on the local date (UTC is 3 hours
 * ahead); it is there so that idx_attempts_answered_at limits the rows read.
 */
function since(day: string) {
  return `a.answered_at >= ${day} AND date(a.answered_at, '-3 hours') >= ${day}`;
}

function filterSql(filters: StatisticsFilters) {
  const questionConditions = ["q.status != 'Anulada'", "q.answer_key IS NOT NULL"];
  const attemptConditions = ["a.is_correct IS NOT NULL"];
  const attemptBindings: string[] = [];
  const questionBindings: string[] = [];
  const period = filters.period || "all";
  if (period === "today") {
    attemptConditions.push("a.answered_at >= date('now', '-3 hours') AND date(a.answered_at, '-3 hours') = date('now', '-3 hours')");
  } else if (period === "7d") {
    attemptConditions.push(since("date('now', '-3 hours', '-6 days')"));
  } else if (period === "30d") {
    attemptConditions.push(since("date('now', '-3 hours', '-29 days')"));
  } else if (period === "custom") {
    if (filters.from) {
      attemptConditions.push(since("date(?)"));
      attemptBindings.push(filters.from, filters.from);
    }
    if (filters.to) {
      attemptConditions.push("a.answered_at < date(?, '+2 days') AND date(a.answered_at, '-3 hours') <= date(?)");
      attemptBindings.push(filters.to, filters.to);
    }
  }
  if (filters.sourceType && filters.sourceType !== "Todas") {
    questionConditions.push("q.source_type = ?");
    questionBindings.push(filters.sourceType);
  }
  return {
    attempts: attemptConditions.join(" AND "),
    questions: questionConditions.join(" AND "),
    bindings: [...attemptBindings, ...questionBindings],
    period,
  };
}

type FilterSql = ReturnType<typeof filterSql>;

/** One row per subject, topic and subtopic. Attempts are added up per question before the joins. */
function groupsStatement(db: D1Database, filter: FilterSql) {
  return db.prepare(`
    SELECT q.discipline_id AS disciplineId, d.name AS disciplineName,
      q.topic_id AS topicId, t.name AS topicName, q.subtopic AS subtopic,
      ${counterNames.map((name) => `SUM(p.${name}) AS ${name}`).join(", ")},
      MAX(p.lastAttemptAt) AS lastAttemptAt
    FROM (
      SELECT a.question_id, ${counterColumns}, MAX(a.answered_at) AS lastAttemptAt
      FROM attempts a WHERE ${filter.attempts} GROUP BY a.question_id
    ) p
    JOIN questions q ON q.id = p.question_id
    JOIN disciplines d ON d.id = q.discipline_id
    LEFT JOIN topics t ON t.id = q.topic_id
    WHERE ${filter.questions}
    GROUP BY q.discipline_id, d.name, q.topic_id, t.name, q.subtopic
    ORDER BY d.name, q.topic_id, q.subtopic
  `).bind(...filter.bindings);
}

function timelineStatement(db: D1Database, filter: FilterSql) {
  return db.prepare(`
    SELECT date(a.answered_at, '-3 hours') AS date,
      COUNT(a.id) AS considered,
      ROUND(100.0 * SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(a.id), 0)) AS grossPercent,
      ROUND(100.0 * AVG(${MASTERY_SQL})) AS masteryPercent
    FROM attempts a
    WHERE ${filter.attempts} AND a.question_id IN (SELECT q.id FROM questions q WHERE ${filter.questions})
    GROUP BY date(a.answered_at, '-3 hours')
    ORDER BY date(a.answered_at, '-3 hours')
  `).bind(...filter.bindings);
}

function summarize(groups: Group[]) {
  const byTopic = performanceBy(groups, (group) => `${group.disciplineId}:${group.topicId}`, (group) => ({
    topicId: group.topicId === null ? null : number(group.topicId),
    topicName: group.topicName ?? "Assunto não informado",
    subtopic: null,
  }));
  const strongestTopic =
    [...byTopic]
      .filter((item) => item.considered >= 5)
      .sort((a, b) => b.masteryPercent - a.masteryPercent || b.considered - a.considered)[0] ?? null;

  const reviewTopic =
    [...byTopic]
      .filter((item) => item.considered > 0)
      .map((item) => ({
        ...item,
        reviewScore: Math.round(
          (100 - item.masteryPercent) +
            item.errors * 4 +
            item.doubts * 2 +
            item.guesses * 2 +
            Math.min(daysSince(item.lastAttemptAt) ?? 0, 30),
        ),
      }))
      .sort((a, b) => (b.reviewScore || 0) - (a.reviewScore || 0) || b.considered - a.considered)[0] ??
    null;

  return { summary: sumCounters(groups), byTopic, strongestTopic, reviewTopic };
}

/** What the dashboard shows of the whole history, without the lists and the timeline of Analytics. */
export async function getStudyOverview() {
  const response = await groupsStatement(getD1(), filterSql({ period: "all" })).all<Group>();
  const { summary, strongestTopic, reviewTopic } = summarize(response.results ?? []);
  return { summary, strongestTopic, reviewTopic };
}

export async function getStatistics(filters: StatisticsFilters = {}): Promise<StatisticsData> {
  const db = getD1();
  const filter = filterSql(filters);
  const [groupResult, timelineResult] = await db.batch<Record<string, unknown>>([
    groupsStatement(db, filter),
    timelineStatement(db, filter),
  ]);
  const groups = (groupResult.results ?? []) as unknown as Group[];
  const { summary, byTopic, strongestTopic, reviewTopic } = summarize(groups);

  // The query sorts by subject name and topic; the sorts below are stable and keep that order.
  const subjectOrder = new Map([...new Set(groups.map((group) => number(group.disciplineId)))].map((id, index) => [id, index]));
  const bySubject = (a: TopicPerformance, b: TopicPerformance) => subjectOrder.get(a.disciplineId)! - subjectOrder.get(b.disciplineId)!;

  return {
    period: filter.period,
    from: filters.from || null,
    to: filters.to || null,
    summary,
    byDiscipline: performanceBy(groups, (group) => String(group.disciplineId), () => ({ topicId: null, topicName: "Todos os assuntos", subtopic: null })),
    byTopic: byTopic.sort((a, b) => bySubject(a, b) || b.masteryPercent - a.masteryPercent || b.considered - a.considered),
    bySubtopic: performanceBy(groups, (group) => `${group.disciplineId}:${group.topicId}:${group.subtopic}`, (group) => ({
      topicId: group.topicId === null ? null : number(group.topicId),
      topicName: group.topicName ?? "Assunto não informado",
      subtopic: group.subtopic ?? "Subassunto não informado",
    })).sort((a, b) => bySubject(a, b) || (a.topicName < b.topicName ? -1 : a.topicName > b.topicName ? 1 : 0) || b.masteryPercent - a.masteryPercent),
    timeline: (timelineResult.results ?? []).map((row) => ({
      date: String(row.date),
      considered: number(row.considered),
      grossPercent: number(row.grossPercent),
      masteryPercent: number(row.masteryPercent),
    })),
    strongestTopic,
    reviewTopic,
  };
}
