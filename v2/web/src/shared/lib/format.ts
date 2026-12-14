// The ONE place that formats dates and numbers for display (UX §10, W6): `Intl` with the active
// Lingui locale, formatters cached per locale + options. Never format by hand, never round
// differently on another screen. Use the `useFormat()` hook in components.
//
// Time zone rule (EXECUTION.md, after web wave 4): every timestamp (RFC 3339 instant) is shown in
// the ORGANIZATION time zone (`/me.tenant.timezone`), never the browser's. The plain functions
// take an explicit `timeZone`; `useFormat()` passes `useOrgTimeZone()`. Calendar dates
// (`YYYY-MM-DD`) have no zone and are formatted in UTC so the day never shifts. Relative times
// ("3 hours ago") are zone-independent.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";

import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";

const cache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat>();

function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat>(
  kind: string,
  locale: string,
  options: object,
  create: () => T,
): T {
  const key = `${kind}|${locale}|${JSON.stringify(options)}`;
  let formatter = cache.get(key) as T | undefined;
  if (!formatter) {
    formatter = create();
    cache.set(key, formatter);
  }
  return formatter;
}

function numberFormat(locale: string, options: Intl.NumberFormatOptions) {
  return cached("n", locale, options, () => new Intl.NumberFormat(locale, options));
}

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions) {
  return cached("d", locale, options, () => new Intl.DateTimeFormat(locale, options));
}

function relativeFormat(locale: string) {
  return cached("r", locale, {}, () => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }));
}

/** `YYYY-MM-DD` (API `format: date`) → a Date at UTC midnight, or null when malformed. */
export function parseIsoDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** RFC 3339 timestamp → Date, or null when malformed. */
function parseTimestamp(timestamp: string): Date | null {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Plain number, e.g. 1,234.5 / 1.234,5. Default: up to 2 fraction digits. */
export function formatNumber(locale: string, value: number, options?: Intl.NumberFormatOptions) {
  return numberFormat(locale, { maximumFractionDigits: 2, ...options }).format(value);
}

/**
 * A 0..100 percentage from the API (e.g. `progress: 87.5`) → "88%" (W-10: whole percentages, one
 * format per screen). Every achievement (objective, KPI, mission summary, dashboard) arrives
 * rounded to 1 decimal by the API and is shown through this function only, so 61.5 reads "62%"
 * everywhere (web-gaps-5); screens never round or reformat an achievement themselves. `exact` keeps up to 1 decimal ("87.5%" / "87,5%") for a tooltip or popover
 * where the precise value can change a decision; never in summaries or tables.
 */
export function formatPercent(locale: string, value: number, exact = false) {
  const digits = exact ? 1 : 0;
  // A small negative that rounds to zero reads "0%", not "-0%" (Intl keeps the sign).
  const shown = Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value;
  return numberFormat(locale, { style: "percent", maximumFractionDigits: digits }).format(
    shown / 100,
  );
}

/**
 * API date (`YYYY-MM-DD`, a calendar day, no time zone) → "Dec 11, 2026" / "11 Des 2026".
 * Formatted in UTC so the day never shifts with any time zone.
 */
export function formatDate(locale: string, isoDate: string) {
  const date = parseIsoDate(isoDate);
  if (!date) return isoDate;
  return dateFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

/** API date → "Dec 11" / "11 Des" (day + month, for chips like "As of Dec 11" in the current year). */
export function formatShortDate(locale: string, isoDate: string) {
  const date = parseIsoDate(isoDate);
  if (!date) return isoDate;
  return dateFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

/**
 * Two API dates as a range with a word, not a dash (W-13): "Dec 7 to 13, 2026" /
 * "7 sampai 13 Des 2026". `word` is the translated "to". Shared parts (month, year) are written
 * once by `Intl.DateTimeFormat.formatRange`.
 */
export function formatDateRange(locale: string, start: string, end: string, word: string) {
  const a = parseIsoDate(start);
  const b = parseIsoDate(end);
  if (!a || !b) return `${formatDate(locale, start)} ${word} ${formatDate(locale, end)}`;
  const parts = dateFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).formatRangeToParts(
    a,
    b,
  );
  return parts
    .map((p) =>
      p.type === "literal" && p.source === "shared" && /[–—-]/u.test(p.value)
        ? ` ${word} `
        : p.value,
    )
    .join("");
}

export interface DateTimeOptions {
  /** Include seconds (audit trail). */
  seconds?: boolean;
  /** Append the zone abbreviation, e.g. "GMT+7" / "WIB" (where a time could be ambiguous). */
  zoneName?: boolean;
}

/**
 * API timestamp (RFC 3339) → "Dec 11, 2026, 4:05 PM" / "11 Des 2026, 16.05" in `timeZone`
 * (the organization zone; see the rule at the top of this file).
 */
export function formatDateTime(
  locale: string,
  timestamp: string,
  timeZone: string,
  options: DateTimeOptions = {},
) {
  const date = parseTimestamp(timestamp);
  if (!date) return timestamp;
  if (!options.seconds && !options.zoneName) {
    return dateFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
  }
  return dateFormat(locale, {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(options.seconds ? { second: "2-digit" } : {}),
    ...(options.zoneName ? { timeZoneName: "short" } : {}),
  }).format(date);
}

/** Time of day of a timestamp in `timeZone`: "4:05 PM" / "16.05". */
export function formatTime(locale: string, timestamp: string, timeZone: string) {
  const date = parseTimestamp(timestamp);
  if (!date) return timestamp;
  return dateFormat(locale, { timeStyle: "short", timeZone }).format(date);
}

/** Calendar day of a timestamp in `timeZone` as `YYYY-MM-DD` (grouping keys, "today" checks). */
export function timestampDay(timestamp: string, timeZone: string): string {
  const date = parseTimestamp(timestamp);
  return date ? todayInZone(timeZone, date) : "";
}

/** Calendar day of a timestamp in `timeZone`, displayed like `formatDate`: "Dec 11, 2026". */
export function formatTimestampDate(locale: string, timestamp: string, timeZone: string) {
  const date = parseTimestamp(timestamp);
  if (!date) return timestamp;
  return dateFormat(locale, { dateStyle: "medium", timeZone }).format(date);
}

/** Weekday of a timestamp in `timeZone`: "Friday" / "Jumat" (`style` "short" → "Fri"). */
export function formatWeekday(
  locale: string,
  timestamp: string,
  timeZone: string,
  style: "long" | "short" = "long",
) {
  const date = parseTimestamp(timestamp);
  if (!date) return timestamp;
  return dateFormat(locale, { weekday: style, timeZone }).format(date);
}

/**
 * Day label of a timestamp in `timeZone` relative to today in that zone: "today" / "yesterday" /
 * "tomorrow" ("hari ini" / "kemarin" / "besok"), otherwise the date ("Dec 9, 2026").
 */
export function formatDayLabel(
  locale: string,
  timestamp: string,
  timeZone: string,
  now: Date = new Date(),
) {
  const day = timestampDay(timestamp, timeZone);
  if (!day) return timestamp;
  const diff = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${todayInZone(timeZone, now)}T00:00:00Z`)) /
      86_400_000,
  );
  if (Math.abs(diff) <= 1) return relativeFormat(locale).format(diff, "day");
  return formatDate(locale, day);
}

const relativeSteps: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.35],
  ["month", 12],
  ["year", Number.POSITIVE_INFINITY],
];

/**
 * "3 hours ago" / "3 jam yang lalu" relative to `now` (default: current time). Zone-independent;
 * pair it with an absolute `formatDateTime` (title or text) in the organization zone.
 */
export function formatRelative(locale: string, timestamp: string, now: number = Date.now()) {
  const time = new Date(timestamp).getTime();
  if (Number.isNaN(time)) return timestamp;
  let amount = (time - now) / 1000;
  for (const [unit, size] of relativeSteps) {
    if (Math.abs(amount) < size) return relativeFormat(locale).format(Math.round(amount), unit);
    amount /= size;
  }
  return timestamp;
}

/**
 * Locale- and zone-bound formatters for components. Re-renders on locale change (Lingui) and on
 * organization time zone change (`/me` is refetched after PATCH /tenant).
 */
export function useFormat() {
  const { i18n } = useLingui();
  const locale = i18n.locale;
  const timeZone = useOrgTimeZone();
  return {
    locale,
    /** The organization time zone every timestamp below is shown in. */
    timeZone,
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      formatNumber(locale, value, options),
    percent: (value: number) => formatPercent(locale, value),
    /** Up to 1 decimal: only inside a tooltip/popover next to a rounded `percent` (W-10). */
    percentExact: (value: number) => formatPercent(locale, value, true),
    /** Calendar date `YYYY-MM-DD` (no zone). */
    date: (isoDate: string) => formatDate(locale, isoDate),
    /** "Dec 11" / "11 Des" (no year). */
    shortDate: (isoDate: string) => formatShortDate(locale, isoDate),
    /** "Dec 7 to 13, 2026" / "7 sampai 13 Des 2026" (W-13). */
    dateRange: (start: string, end: string) => formatDateRange(locale, start, end, i18n._(msg`to`)),
    dateTime: (timestamp: string, options?: DateTimeOptions) =>
      formatDateTime(locale, timestamp, timeZone, options),
    time: (timestamp: string) => formatTime(locale, timestamp, timeZone),
    /** Date part of a timestamp (in the org zone). */
    timestampDate: (timestamp: string) => formatTimestampDate(locale, timestamp, timeZone),
    /** `YYYY-MM-DD` of a timestamp in the org zone (grouping key). */
    timestampDay: (timestamp: string) => timestampDay(timestamp, timeZone),
    weekday: (timestamp: string, style?: "long" | "short") =>
      formatWeekday(locale, timestamp, timeZone, style),
    dayLabel: (timestamp: string) => formatDayLabel(locale, timestamp, timeZone),
    relative: (timestamp: string) => formatRelative(locale, timestamp),
  };
}
