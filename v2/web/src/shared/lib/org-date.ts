// Calendar-day helpers in the organization time zone. The API evaluates `due=today|overdue|week`
// in the organization time zone (`Tenant.timezone`, IANA, default Asia/Jakarta), so
// "overdue"/"today" on screen must use the same calendar day, not the browser's.
import { meQueryKey } from "@/api/me-session";
import type { Me } from "@/api/generated/model/me";
import { queryClient } from "@/app/query-client";
import { useSession } from "@/app/session";

/** Contract default of `Tenant.timezone`; used until `/me` has loaded. */
export const ORG_TIME_ZONE = "Asia/Jakarta";

/** The organization time zone from `/me.tenant.timezone` (falls back to the contract default). */
export function useOrgTimeZone(): string {
  return useSession().me?.tenant.timezone ?? ORG_TIME_ZONE;
}

/**
 * Non-hook read of `/me.tenant.timezone` from the Query cache (for plain helpers such as
 * `todayInZone()`). Components that must re-render when the zone changes use `useOrgTimeZone()`;
 * `/me` is refetched after PATCH /tenant, which re-renders the shell and its pages anyway.
 */
export function currentOrgTimeZone(): string {
  return queryClient.getQueryData<Me>(meQueryKey())?.tenant.timezone ?? ORG_TIME_ZONE;
}

const todayFormatters = new Map<string, Intl.DateTimeFormat>();

/** Today's date ("YYYY-MM-DD") in `timeZone`. */
export function todayInZone(
  timeZone: string = currentOrgTimeZone(),
  now: Date = new Date(),
): string {
  let f = todayFormatters.get(timeZone);
  if (!f) {
    // en-CA formats as YYYY-MM-DD.
    f = new Intl.DateTimeFormat("en-CA", {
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

/** Whole days from `from` to `to` (both "YYYY-MM-DD"); negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

/** Minutes `timeZone` is ahead of UTC at instant `at` (e.g. +420 for Asia/Jakarta). */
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

/**
 * RFC 3339 instant (UTC, "…Z") of 00:00 on calendar day `date` ("YYYY-MM-DD") in `timeZone`. For
 * `from`/`to` query filters on timestamps: a user's day range [a, b] is
 * `from = dayStartInZone(a, tz)`, `to = dayStartInZone(addDays(b, 1), tz)` (exclusive).
 */
export function dayStartInZone(date: string, timeZone: string = currentOrgTimeZone()): string {
  const midnightUtc = Date.parse(`${date}T00:00:00Z`);
  let ts = midnightUtc - zoneOffsetMinutes(timeZone, midnightUtc) * 60_000;
  // Re-check at the candidate instant (the offset can differ across a DST change).
  const offset = zoneOffsetMinutes(timeZone, ts);
  ts = midnightUtc - offset * 60_000;
  return new Date(ts).toISOString();
}

/** `date` ("YYYY-MM-DD") plus `days` calendar days (UTC arithmetic: no zone); "" when malformed. */
export function addDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || Number.isNaN(ms)) return "";
  return new Date(ms + days * DAY_MS).toISOString().slice(0, 10);
}
