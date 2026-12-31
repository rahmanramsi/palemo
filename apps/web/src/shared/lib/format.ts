import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";

import { daysBetween, todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";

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

export function parseIsoDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!m) return null;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseTimestamp(timestamp: string): Date | null {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatNumber(locale: string, value: number, options?: Intl.NumberFormatOptions) {
  return numberFormat(locale, {
    maximumFractionDigits: 2,
    signDisplay: "negative",
    ...options,
  }).format(value);
}

export function formatPercent(locale: string, value: number, exact = false) {
  const digits = exact ? 1 : 0;
  const withoutNegativeZero = Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value;
  return numberFormat(locale, { style: "percent", maximumFractionDigits: digits }).format(
    withoutNegativeZero / 100,
  );
}

export function completionPercent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.floor((Math.min(Math.max(done, 0), total) * 100) / total);
}

export function formatDate(locale: string, isoDate: string) {
  const date = parseIsoDate(isoDate);
  if (!date) return isoDate;
  return dateFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

export function formatShortDate(locale: string, isoDate: string) {
  const date = parseIsoDate(isoDate);
  if (!date) return isoDate;
  return dateFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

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
  seconds?: boolean;
  zoneName?: boolean;
}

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

export function formatTime(locale: string, timestamp: string, timeZone: string) {
  const date = parseTimestamp(timestamp);
  if (!date) return timestamp;
  return dateFormat(locale, { timeStyle: "short", timeZone }).format(date);
}

export function timestampDay(timestamp: string, timeZone: string): string {
  const date = parseTimestamp(timestamp);
  return date ? todayInZone(timeZone, date) : "";
}

export function formatTimestampDate(locale: string, timestamp: string, timeZone: string) {
  const date = parseTimestamp(timestamp);
  if (!date) return timestamp;
  return dateFormat(locale, { dateStyle: "medium", timeZone }).format(date);
}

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

export function formatMoment(
  locale: string,
  timestamp: string,
  timeZone: string,
  now: Date = new Date(),
) {
  const date = parseTimestamp(timestamp);
  if (!date) return timestamp;
  const day = timestampDay(timestamp, timeZone);
  const today = todayInZone(timeZone, now);
  const time = formatTime(locale, timestamp, timeZone);
  const daysAgo = daysBetween(day, today);
  if (daysAgo === 0 || daysAgo === 1) {
    const word = relativeFormat(locale).format(-daysAgo, "day");
    return `${word.charAt(0).toLocaleUpperCase(locale)}${word.slice(1)} ${time}`;
  }
  const dayText =
    day.slice(0, 4) === today.slice(0, 4) ? formatShortDate(locale, day) : formatDate(locale, day);
  return `${dayText} ${time}`;
}

export function useFormat() {
  const { i18n } = useLingui();
  const locale = i18n.locale;
  const timeZone = useOrgTimeZone();
  return {
    locale,
    timeZone,
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      formatNumber(locale, value, options),
    percent: (value: number) => formatPercent(locale, value),
    percentExact: (value: number) => formatPercent(locale, value, true),
    date: (isoDate: string) => formatDate(locale, isoDate),
    shortDate: (isoDate: string) => formatShortDate(locale, isoDate),
    dateRange: (start: string, end: string) => formatDateRange(locale, start, end, i18n._(msg`to`)),
    dateTime: (timestamp: string, options?: DateTimeOptions) =>
      formatDateTime(locale, timestamp, timeZone, options),
    moment: (timestamp: string, now?: Date) => formatMoment(locale, timestamp, timeZone, now),
    time: (timestamp: string) => formatTime(locale, timestamp, timeZone),
    timestampDate: (timestamp: string) => formatTimestampDate(locale, timestamp, timeZone),
    timestampDay: (timestamp: string) => timestampDay(timestamp, timeZone),
    weekday: (timestamp: string, style?: "long" | "short") =>
      formatWeekday(locale, timestamp, timeZone, style),
    dayLabel: (timestamp: string) => formatDayLabel(locale, timestamp, timeZone),
  };
}
