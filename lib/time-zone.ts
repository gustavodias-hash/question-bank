// Study days in the time zone of the person. The browser sends its IANA name in the `timeZone`
// parameter; the API and the demo turn days into UTC instants here, so both give the same result.
// SQLite does not know time zones, so the rules always come from Intl.
// No "@/" alias: the Site, the API Worker, lib/demo and Node tests all load this file directly.

/** Used when the browser sends no time zone, or an unknown one. */
export const DEFAULT_TIME_ZONE = "America/Sao_Paulo";

const DAY = 86_400_000;
const LAST_DAY = "9999-12-31";

/** The IANA name when it exists, otherwise the default. Offsets such as "+05:30" are refused: they have no DST rules. */
export function resolveTimeZone(value: string | null | undefined): string {
  if (!value || value.length > 64 || !/^[A-Za-z][\w+/-]*$/.test(value)) return DEFAULT_TIME_ZONE;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** Time zone of this browser, to show times and to send with a request that counts days. */
export const browserTimeZone = () => resolveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);

const wholeSecond = (ms: number) => Math.floor(ms / 1000) * 1000;

/** First instant in (low, high] that passes the test, false before it and true after it. All in whole seconds. */
function firstInstant(low: number, high: number, passes: (ms: number) => boolean) {
  while (high - low > 1000) {
    const middle = wholeSecond((low + high) / 2);
    if (passes(middle)) high = middle; else low = middle;
  }
  return high;
}

export type StudyCalendar = ReturnType<typeof studyCalendar>;

export function studyCalendar(timeZone: string | null | undefined) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: resolveTimeZone(timeZone), hourCycle: "h23",
    year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  });
  /** The clock on the wall at this instant, as if it were UTC. */
  const wallTime = (ms: number) => {
    const [month, day, year, hour, minute, second] = format.format(ms).match(/\d+/g)!.map(Number);
    return new Date(0).setUTCFullYear(year, month - 1, day) + ((hour * 60 + minute) * 60 + second) * 1000;
  };
  const offset = (ms: number) => wallTime(ms) - wholeSecond(ms);
  /** Day (YYYY-MM-DD) of an instant. */
  const dayOf = (ms: number) => new Date(wallTime(ms)).toISOString().slice(0, 10);
  return {
    dayOf,
    /** First instant of a day. It is not always midnight: some places change the clock at 0:00. */
    startOf(day: string) {
      const utc = Date.parse(day);
      return firstInstant(utc - DAY, utc + DAY, (ms) => dayOf(ms) >= day);
    },
    /** The offsets from UTC in an interval, oldest first, each with the instant when it starts. */
    offsets(from: number, to: number) {
      const last = wholeSecond(to);
      const changes = [{ since: from, minutes: Math.round(offset(from) / 60_000) }];
      // The shortest known period between two changes is about a month (daylight time suspended in Ramadan).
      for (let low = from; low < last; low += 14 * DAY) {
        const high = Math.min(low + 14 * DAY, last), next = offset(high);
        if (next !== offset(low)) changes.push({ since: firstInstant(low, high, (ms) => offset(ms) === next), minutes: Math.round(next / 60_000) });
      }
      return changes;
    },
  };
}

/** The day `count` days after (or before) another one. */
export function addDays(day: string, count: number) {
  return new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);
}

/** Instants from `start` up to, but not including, `end`. A missing side is open. */
export type StudyRange = { start?: number; end?: number };
export type StudyPeriod = { period?: string | null; from?: string | null; to?: string | null };

const NOTHING: StudyRange = { start: 0, end: 0 };
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** The instants between two days, both included. A day that does not exist matches nothing. */
export function dayRange(calendar: StudyCalendar, from?: string | null, to?: string | null): StudyRange {
  if ((from && !isDay(from)) || (to && !isDay(to))) return NOTHING;
  return {
    ...(from ? { start: calendar.startOf(from) } : {}),
    ...(to && to < LAST_DAY ? { end: calendar.startOf(addDays(to, 1)) } : {}),
  };
}

/** The instants of a period of Analytics ("today", "7d", "30d", "custom" or everything). */
export function periodRange(calendar: StudyCalendar, { period, from, to }: StudyPeriod, nowMs: number): StudyRange {
  const today = calendar.dayOf(nowMs);
  if (period === "today") return dayRange(calendar, today, today);
  if (period === "7d") return dayRange(calendar, addDays(today, -6));
  if (period === "30d") return dayRange(calendar, addDays(today, -29));
  return period === "custom" ? dayRange(calendar, from, to) : {};
}

export const inRange = (ms: number, { start, end }: StudyRange) => (start === undefined || ms >= start) && (end === undefined || ms < end);
