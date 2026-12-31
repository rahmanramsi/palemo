import { hashKey } from "@tanstack/react-query";
import type { HistoryState } from "@tanstack/react-router";

import { readPreference, writePreference } from "@/app/preferences-storage";
import { historyKeyOf } from "@/features/tasks/board/board-memory";
import {
  searchOfPlace,
  startOf,
  type CalendarPlace,
  type CalendarScale,
  type CalendarSearch,
} from "@/features/tasks/calendar/calendar-dates";
import type { Spot } from "@/features/tasks/calendar/month-scroll";

const SCALE_KEY = "palemo-calendar-scale";
const MAX_CALENDARS = 12;

export type CalendarPosition = {
  entry: string;
  address: string;
  spot: Spot;
  seenMonth: boolean;
  top: number;
  expanded: readonly string[];
  pinned: string | null;
  adding: { date: string; title: string } | null;
  opened: { taskId: string; segment: string | null } | null;
};

const positions = new Map<string, CalendarPosition>();
let lastPlace: CalendarPlace | null = null;

export const readCalendarScale = (): CalendarScale =>
  readPreference(SCALE_KEY) === "week" ? "week" : "month";
export const keepCalendarScale = (scale: CalendarScale): void => writePreference(SCALE_KEY, scale);

export function noteCalendarPlace(place: CalendarPlace): void {
  lastPlace = place;
}

export function calendarEntrySearch(cameFromTasks: boolean, today: string): CalendarSearch {
  const place = cameFromTasks ? lastPlace : null;
  return searchOfPlace(place ?? startOf(readCalendarScale(), today));
}

export function addressOf({ month, since, week }: CalendarSearch): string {
  return week ? `week/${week}` : `${month ?? ""}/${since ?? ""}`;
}

export function rememberCalendar(identity: readonly unknown[], position: CalendarPosition): void {
  const calendar = hashKey(identity);
  positions.delete(calendar);
  positions.set(calendar, position);
  const oldest = positions.keys().next().value;
  if (positions.size > MAX_CALENDARS && oldest !== undefined) positions.delete(oldest);
}

export function recallCalendar(
  identity: readonly unknown[],
  state: HistoryState,
): CalendarPosition | null {
  const position = positions.get(hashKey(identity));
  if (!position) return null;
  const sameEntry = position.entry !== "" && position.entry === historyKeyOf(state);
  return sameEntry || state.palemoReturn ? position : null;
}
