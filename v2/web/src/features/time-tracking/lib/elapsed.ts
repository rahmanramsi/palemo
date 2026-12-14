// Server-relative elapsed time for the running timer (J-S3) and duration formatting.
import { useSyncExternalStore } from "react";

import type { TimeEntry } from "@/api/generated/model/timeEntry";

/** The server never lets an entry run longer than 12 hours (then it auto-closes). */
export const MAX_ENTRY_SECONDS = 12 * 60 * 60;

/** Seconds since `startedAt`, using the server clock (`offsetMs` = server − client). */
export function elapsedSeconds(startedAt: string, offsetMs: number, now = Date.now()): number {
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) return 0;
  const seconds = Math.floor((now + offsetMs - started) / 1000);
  return Math.min(Math.max(seconds, 0), MAX_ENTRY_SECONDS);
}

// One shared 1 Hz clock for every running-timer display (shell, phone bar, task card). It only
// ticks while at least one display is subscribed, i.e. while a timer runs; ticks are aligned to
// whole seconds so all displays change together.
const listeners = new Set<() => void>();
let clockNow = Date.now();
let tickHandle: ReturnType<typeof setTimeout> | undefined;

function tick() {
  clockNow = Date.now();
  listeners.forEach((listener) => listener());
  tickHandle = setTimeout(tick, 1000 - (clockNow % 1000));
}

function subscribeClock(listener: () => void) {
  listeners.add(listener);
  if (tickHandle === undefined) {
    clockNow = Date.now();
    tickHandle = setTimeout(tick, 1000 - (clockNow % 1000));
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && tickHandle !== undefined) {
      clearTimeout(tickHandle);
      tickHandle = undefined;
    }
  };
}
const subscribeNothing = () => () => {};
const getClock = () => clockNow;

/** Elapsed seconds of `entry`, re-rendering once per second only while it runs. */
export function useElapsedSeconds(entry: TimeEntry | null, offsetMs: number): number {
  const startedAt = entry && !entry.ended_at ? entry.started_at : null;
  // Subscribing refreshes the clock, and React re-reads it right after subscribing.
  const now = useSyncExternalStore(startedAt ? subscribeClock : subscribeNothing, getClock);
  return startedAt ? elapsedSeconds(startedAt, offsetMs, now) : 0;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "1:05:09" — the live clock (hours unpadded, at most 12). */
export function formatClock(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return `${h}:${pad(m)}:${pad(totalSeconds % 60)}`;
}
