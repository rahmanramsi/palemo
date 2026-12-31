import { addDays, daysBetween } from "@/shared/lib/org-date";
import { isoDate } from "@/shared/lib/search";

export const timelineScales = ["week", "month", "quarter"] as const;
export type TimelineScale = (typeof timelineScales)[number];

const EPOCH = "1970-01-01";

export const dayNo = (date: string): number => daysBetween(EPOCH, date);
export const dateAt = (day: number): string => addDays(EPOCH, day);

const FIRST_DAY = dayNo("1010-01-01");
const LAST_DAY = dayNo("9989-12-31");
export const clampDay = (day: number): number => Math.min(Math.max(day, FIRST_DAY), LAST_DAY);

export const timelineDateParam = {
  parse: (value: unknown): string | undefined => {
    const date = isoDate.parse(value);
    if (!date) return undefined;
    const day = dayNo(date);
    return clampDay(day) === day ? date : undefined;
  },
};
