export type RelativeAge =
  | { kind: "just_now" }
  | { kind: "minutes"; count: number }
  | { kind: "hours"; count: number }
  | { kind: "yesterday" }
  | { kind: "days"; count: number }
  | { kind: "date"; text: string };

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const RELATIVE_DAYS_LIMIT = 7;
const LOCALE_FORMATTING_AS_ISO_DATE = "en-CA";

export type DurationUnit = "minute" | "hour" | "day" | "week" | "month" | "year";

const durationSteps: readonly [DurationUnit, number][] = [
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.35],
  ["month", 12],
  ["year", Number.POSITIVE_INFINITY],
];

export function durationParts(ms: number): { unit: DurationUnit; value: number } {
  let amount = Math.max(0, ms) / MINUTE_MS;
  for (const [unit, size] of durationSteps) {
    const whole = Math.max(1, Math.floor(amount));
    if (whole < size) return { unit, value: whole };
    amount /= size;
  }
  return { unit: "year", value: Math.max(1, Math.floor(amount)) };
}

const durationFormatters = new Map<string, Intl.NumberFormat>();

export function formatDuration(locale: string, ms: number): string {
  const { unit, value } = durationParts(ms);
  const key = `${locale}|${unit}`;
  let nf = durationFormatters.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" });
    durationFormatters.set(key, nf);
  }
  return nf.format(value);
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, f);
  }
  return f;
}

function calendarDay(time: number, timeZone: string): string {
  return formatter(LOCALE_FORMATTING_AS_ISO_DATE, {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(time);
}

function calendarDaysBetween(earlier: string, later: string): number {
  return Math.round(
    (Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / DAY_MS,
  );
}

function absoluteDate(locale: string, time: number, now: number, timeZone: string): string {
  const sameYear =
    calendarDay(time, timeZone).slice(0, 4) === calendarDay(now, timeZone).slice(0, 4);
  return formatter(locale, {
    timeZone,
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(time);
}

export function relativeAge(
  locale: string,
  timestamp: string,
  now: number,
  timeZone: string,
): RelativeAge | null {
  const time = Date.parse(timestamp);
  if (Number.isNaN(time)) return null;
  const elapsed = now - time;
  if (elapsed < MINUTE_MS) {
    return elapsed > -MINUTE_MS
      ? { kind: "just_now" }
      : { kind: "date", text: absoluteDate(locale, time, now, timeZone) };
  }
  if (elapsed < DAY_MS) {
    const { unit, value } = durationParts(elapsed);
    return unit === "minute" ? { kind: "minutes", count: value } : { kind: "hours", count: value };
  }
  const days = calendarDaysBetween(calendarDay(time, timeZone), calendarDay(now, timeZone));
  if (days <= 1) return { kind: "yesterday" };
  if (days < RELATIVE_DAYS_LIMIT) return { kind: "days", count: days };
  return { kind: "date", text: absoluteDate(locale, time, now, timeZone) };
}
