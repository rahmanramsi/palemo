import { addDays } from "@/shared/lib/org-date";
import { isoWeekdayOf } from "@/shared/tasks/recurrence-rule";

export const calendarScales = ["week", "month"] as const;
export type CalendarScale = (typeof calendarScales)[number];

export type CalendarSearch = {
  week?: string | undefined;
  month?: string | undefined;
  since?: string | undefined;
  day?: string | undefined;
};

const DAY_MS = 86_400_000;
const GRID_DAYS = 42;
const EPOCH_IS_THURSDAY = 3;
const monthPattern = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;

export const isMonth = (value: unknown): value is string =>
  typeof value === "string" && monthPattern.test(value);

export const monthParam = {
  parse: (value: unknown): string | undefined => (isMonth(value) ? value : undefined),
};

export const monthOf = (date: string): string => date.slice(0, 7);
export const columnOf = (date: string): number => isoWeekdayOf(date) - 1;
export const mondayOf = (date: string): string => addDays(date, -columnOf(date));

export const weekNo = (date: string): number =>
  Math.floor((Date.parse(`${date}T00:00:00Z`) / DAY_MS + EPOCH_IS_THURSDAY) / 7);
export const mondayAt = (week: number): string =>
  new Date((week * 7 - EPOCH_IS_THURSDAY) * DAY_MS).toISOString().slice(0, 10);

export const FIRST_WEEK = weekNo("1000-01-06");
export const LAST_WEEK = weekNo("9999-12-20");
export const clampWeek = (week: number): number => Math.min(Math.max(week, FIRST_WEEK), LAST_WEEK);

export const daysOfWeek = (week: number): string[] => {
  const monday = mondayAt(week);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};

export const firstWeekOf = (month: string): number => weekNo(`${month}-01`);

export function monthAfter(month: string, by: number): string {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  const next = date.toISOString().slice(0, 7);
  return isMonth(next) ? next : month;
}

export function monthGrid(month: string): string[] {
  const monday = mondayOf(`${month}-01`);
  return Array.from({ length: GRID_DAYS }, (_, i) => addDays(monday, i));
}

export const addressSearchOf = ({ week, month, since }: CalendarSearch): CalendarSearch => ({
  week,
  month,
  since,
});

export type MonthShare = readonly [month: string, days: number];

export function monthsInWeek(week: number): readonly MonthShare[] {
  const monday = mondayAt(week);
  const sunday = addDays(monday, 6);
  const after = Number(sunday.slice(8));
  if (after >= 7) return [[monthOf(monday), 7]];
  return [
    [monthOf(monday), 7 - after],
    [monthOf(sunday), after],
  ];
}

export type MonthPlace = { scale: "month"; month: string; week: number };
export type WeekPlace = { scale: "week"; week: number };
export type CalendarPlace = MonthPlace | WeekPlace;

function isNearMonth(week: number, month: string): boolean {
  return week >= firstWeekOf(month) - 6 && week <= firstWeekOf(monthAfter(month, 1));
}

export function placeOf(search: CalendarSearch, today: string): CalendarPlace {
  if (search.week) return { scale: "week", week: clampWeek(weekNo(search.week)) };
  const month = search.month ?? monthOf(today);
  const since = search.since ? weekNo(search.since) : null;
  const week = since !== null && isNearMonth(since, month) ? since : firstWeekOf(month);
  return { scale: "month", month, week };
}

export function searchOfPlace(place: CalendarPlace): CalendarSearch {
  if (place.scale === "week") {
    return { week: mondayAt(place.week), month: undefined, since: undefined };
  }
  const since = place.week === firstWeekOf(place.month) ? undefined : mondayAt(place.week);
  return { month: place.month, week: undefined, since };
}

export function startOf(scale: CalendarScale, today: string): CalendarPlace {
  if (scale === "week") return { scale, week: weekNo(today) };
  return { scale, month: monthOf(today), week: firstWeekOf(monthOf(today)) };
}

export function monthForWeek(week: number, today: string, seen: string | null): string {
  const days = daysOfWeek(week);
  if (seen && days.some((day) => monthOf(day) === seen)) return seen;
  return monthOf(days.includes(today) ? today : days[3]!);
}

export function weekForMonth(month: string, day: string | undefined, today: string): number {
  if (day && monthGrid(month).includes(day)) return weekNo(day);
  return month === monthOf(today) ? weekNo(today) : firstWeekOf(month);
}

export function chosenDay(search: CalendarSearch, today: string): string {
  const place = placeOf(search, today);
  const month = place.scale === "month" ? place.month : null;
  return shownDay(month ? monthGrid(month) : daysOfWeek(place.week), search.day, today, month);
}

export function shownDay(
  days: readonly string[],
  asked: string | undefined,
  today: string,
  month: string | null,
): string {
  if (asked && days.includes(asked)) return asked;
  if (month) return monthOf(today) === month ? today : `${month}-01`;
  return days.includes(today) ? today : days[0]!;
}
