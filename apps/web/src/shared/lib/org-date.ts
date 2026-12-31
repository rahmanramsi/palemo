import { meQueryKey } from "@/api/me-session";
import type { Me } from "@/api/generated/model/me";
import { queryClient } from "@/app/query-client";
import { useSession } from "@/app/session";

export const ORG_TIME_ZONE = "Asia/Jakarta";

export function useOrgTimeZone(): string {
  return useSession().me?.tenant.timezone ?? ORG_TIME_ZONE;
}

export function currentOrgTimeZone(): string {
  return queryClient.getQueryData<Me>(meQueryKey())?.tenant.timezone ?? ORG_TIME_ZONE;
}

const LOCALE_FORMATTING_AS_ISO_DATE = "en-CA";

const todayFormatters = new Map<string, Intl.DateTimeFormat>();

export function todayInZone(
  timeZone: string = currentOrgTimeZone(),
  now: Date = new Date(),
): string {
  let f = todayFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE_FORMATTING_AS_ISO_DATE, {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    todayFormatters.set(timeZone, f);
  }
  return f.format(now);
}

const DAY_MS = 86_400_000;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function zoneOffsetMinutes(timeZone: string, at: number): number {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    partsFormatters.set(timeZone, f);
  }
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(at)) p[part.type] = Number(part.value);
  const asUtc = Date.UTC(
    p["year"]!,
    p["month"]! - 1,
    p["day"]!,
    p["hour"]!,
    p["minute"]!,
    p["second"]!,
  );
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60_000);
}

export function dayStartInZone(date: string, timeZone: string = currentOrgTimeZone()): string {
  const midnightUtc = Date.parse(`${date}T00:00:00Z`);
  let ts = midnightUtc - zoneOffsetMinutes(timeZone, midnightUtc) * 60_000;
  const offsetAfterPossibleDstChange = zoneOffsetMinutes(timeZone, ts);
  ts = midnightUtc - offsetAfterPossibleDstChange * 60_000;
  return new Date(ts).toISOString();
}

export function addDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || Number.isNaN(ms)) return "";
  return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}
