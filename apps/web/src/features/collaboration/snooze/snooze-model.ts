import type { Snooze } from "@/api/generated/model/snooze";
import type { SnoozeInput } from "@/api/generated/model/snoozeInput";
import type { SnoozeList } from "@/api/generated/model/snoozeList";
import type { SnoozePreset } from "@/api/generated/model/snoozePreset";
import type { SnoozeResult } from "@/api/generated/model/snoozeResult";

export const snoozePresets: readonly SnoozePreset[] = [
  "one_hour",
  "three_hours",
  "one_day",
  "three_days",
  "one_week",
];

export const SNOOZE_MAX_DAYS = 366;
export const SNOOZE_UNDO_MS = 10_000;
export const SNOOZE_SLOT_MINUTES = 15;
export const SNOOZE_DEFAULT_TIME = "09:00";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const NIGHT_START_HOUR = 22;
const MORNING_END_HOUR = 6;
const MORNING_HOUR = 9;

const presetDays: Partial<Record<SnoozePreset, number>> = {
  one_day: 1,
  three_days: 3,
  one_week: 7,
};

const presetHours: Partial<Record<SnoozePreset, number>> = {
  one_hour: 1,
  three_hours: 3,
};

export function currentTime(): number {
  return Date.now();
}

type ZonedParts = { date: string; hour: number; minute: number };

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

function rawParts(at: number, timeZone: string): Record<string, number> {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(at))
    parts[part.type] = Number(part.value);
  return parts;
}

function offsetMinutes(at: number, timeZone: string): number {
  const p = rawParts(at, timeZone);
  const asUtc = Date.UTC(
    p["year"]!,
    p["month"]! - 1,
    p["day"]!,
    p["hour"]!,
    p["minute"]!,
    p["second"]!,
  );
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / MINUTE_MS);
}

const pad = (value: number) => String(value).padStart(2, "0");

export function zonedParts(at: number, timeZone: string): ZonedParts {
  const p = rawParts(at, timeZone);
  return {
    date: `${p["year"]}-${pad(p["month"]!)}-${pad(p["day"]!)}`,
    hour: p["hour"]!,
    minute: p["minute"]!,
  };
}

export function zonedInstant(date: string, hour: number, minute: number, timeZone: string): number {
  const wall = Date.parse(`${date}T${pad(hour)}:${pad(minute)}:00Z`);
  if (Number.isNaN(wall)) return Number.NaN;
  let at = wall - offsetMinutes(wall, timeZone) * MINUTE_MS;
  at = wall - offsetMinutes(at, timeZone) * MINUTE_MS;
  return at;
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function presetUntil(preset: SnoozePreset, now: number, timeZone: string): number {
  const hours = presetHours[preset];
  if (hours !== undefined) return now + hours * 60 * MINUTE_MS;
  const local = zonedParts(now, timeZone);
  let date = shiftDate(local.date, presetDays[preset] ?? 0);
  let { hour, minute } = local;
  if (hour >= NIGHT_START_HOUR) {
    date = shiftDate(date, 1);
    hour = MORNING_HOUR;
    minute = 0;
  } else if (hour < MORNING_END_HOUR) {
    hour = MORNING_HOUR;
    minute = 0;
  }
  return zonedInstant(date, hour, minute, timeZone);
}

export const snoozeTimeSlots: readonly string[] = Array.from(
  { length: (24 * 60) / SNOOZE_SLOT_MINUTES },
  (_, index) => {
    const minutes = index * SNOOZE_SLOT_MINUTES;
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  },
);

export function parseSlot(time: string): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})$/u.exec(time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

export type SnoozeDateLimits = { min: string; max: string };

export function snoozeDateLimits(now: number, timeZone: string): SnoozeDateLimits {
  const today = zonedParts(now, timeZone).date;
  return { min: today, max: shiftDate(today, SNOOZE_MAX_DAYS) };
}

export function defaultSnoozeDate(now: number, timeZone: string): string {
  return shiftDate(zonedParts(now, timeZone).date, 1);
}

export type PickedUntil =
  { ok: true; until: string } | { ok: false; reason: "incomplete" | "past" | "too_far" };

export function pickedUntil(
  date: string,
  time: string,
  now: number,
  timeZone: string,
): PickedUntil {
  const slot = parseSlot(time);
  if (!date || !slot) return { ok: false, reason: "incomplete" };
  const at = zonedInstant(date, slot.hour, slot.minute, timeZone);
  if (Number.isNaN(at)) return { ok: false, reason: "incomplete" };
  if (at <= now) return { ok: false, reason: "past" };
  if (at > now + SNOOZE_MAX_DAYS * DAY_MS) return { ok: false, reason: "too_far" };
  return { ok: true, until: new Date(at).toISOString() };
}

export type SnoozeUndo = { kind: "delete" } | { kind: "restore"; input: SnoozeInput };

export function snoozeUndoOf(result: SnoozeResult): SnoozeUndo {
  return result.previous_until
    ? { kind: "restore", input: { until: result.previous_until } }
    : { kind: "delete" };
}

type InfiniteSnoozes = { pages: SnoozeList[]; pageParams: unknown[] };
export type CachedSnoozes = SnoozeList | InfiniteSnoozes | undefined;

function mapSnoozes(data: CachedSnoozes, update: (items: Snooze[]) => Snooze[]): CachedSnoozes {
  if (!data) return data;
  if ("pages" in data)
    return { ...data, pages: data.pages.map((page) => ({ ...page, items: update(page.items) })) };
  return { ...data, items: update(data.items) };
}

export function withoutSnoozedTasks(
  data: CachedSnoozes,
  taskIds: ReadonlySet<string>,
): CachedSnoozes {
  return mapSnoozes(data, (items) => items.filter((item) => !taskIds.has(item.task_id)));
}

export async function snoozeThenOffer(
  request: () => Promise<SnoozeResult>,
  offer: (result: SnoozeResult) => void,
  onError: (error: unknown) => void,
): Promise<void> {
  let result: SnoozeResult;
  try {
    result = await request();
  } catch (error) {
    onError(error);
    return;
  }
  offer(result);
}
