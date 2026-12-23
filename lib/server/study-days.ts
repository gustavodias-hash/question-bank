import type { StudyCalendar, StudyRange } from "@/lib/time-zone";

/** Offsets are read from here on. Older answers, which cannot exist in this app, use the first one. */
const FIRST_OFFSET = Date.UTC(2000, 0, 1);

/** An instant in the format of CURRENT_TIMESTAMP, which is UTC and sorts as text. */
const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

/** Conditions that keep a CURRENT_TIMESTAMP column inside a range. The bare column lets an index limit the rows read. */
export function rangeConditions(column: string, { start, end }: StudyRange) {
  const conditions: string[] = [], bindings: string[] = [];
  if (start !== undefined) { conditions.push(`${column} >= ?`); bindings.push(sqlTime(start)); }
  if (end !== undefined) { conditions.push(`${column} < ?`); bindings.push(sqlTime(end)); }
  return { conditions, bindings };
}

/**
 * SQL of the study day of a column, with the offset that was in force at each answer. The time zone
 * itself never gets into the SQL: only the instants and the minutes calculated from it.
 */
export function studyDaySql(column: string, calendar: StudyCalendar, range: StudyRange, nowMs: number) {
  const from = Math.max(range.start ?? FIRST_OFFSET, FIRST_OFFSET);
  const offsets = calendar.offsets(from, Math.max(from, nowMs));
  const [first, ...changes] = offsets.map(({ since, minutes }) => ({ since, modifier: `'${minutes} minutes'` }));
  if (!changes.length) return `date(${column}, ${first.modifier})`;
  // Newest first: most answers are recent and stop at the first comparison.
  const cases = changes.reverse().map(({ since, modifier }) => `WHEN ${column} >= '${sqlTime(since)}' THEN ${modifier}`);
  return `date(${column}, CASE ${cases.join(" ")} ELSE ${first.modifier} END)`;
}
