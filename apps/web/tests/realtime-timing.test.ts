import { describe, expect, test } from "bun:test";

import {
  flushDelay,
  pollDelay,
  reconnectDelay,
  resyncDelay,
  retryDelay,
  sessionCheckDelay,
} from "../src/app/realtime/timing";

const TABS = 300;
const shares = Array.from({ length: TABS }, (_, tab) => tab / TABS);

function busiest(delays: readonly number[], windowMs: number): number {
  return Math.max(
    ...delays.map((from) => delays.filter((at) => at >= from && at < from + windowMs).length),
  );
}

const first = (share: number) =>
  flushDelay({ sinceLastFlush: Number.POSITIVE_INFINITY, searching: false, share });

describe("reload timing over many tabs", () => {
  test("one signal reloads the tabs over three seconds", () => {
    const delays = shares.map(first);
    expect(Math.min(...delays)).toBe(250);
    expect(Math.max(...delays)).toBeLessThanOrEqual(3_250);
    expect(busiest(delays, 250)).toBeLessThanOrEqual(TABS / 10);
  });

  test("a steady row of signals keeps the tabs apart and three seconds between reloads", () => {
    const flushes = shares.map(first);
    const next = flushes.map(
      (at, tab) =>
        3_300 +
        flushDelay({ sinceLastFlush: 3_300 - at, searching: false, share: shares[tab] ?? 0 }),
    );
    expect(busiest(next, 250)).toBeLessThanOrEqual(TABS / 5);
    next.forEach((at, tab) => expect(at - (flushes[tab] ?? 0)).toBeGreaterThanOrEqual(3_000));
  });

  test("a searched board waits eight seconds between reloads, never longer", () => {
    for (const share of shares) {
      expect(flushDelay({ sinceLastFlush: 0, searching: true, share })).toBe(8_000);
    }
  });

  test("a full reload is spread wider, widest for tabs nobody looks at", () => {
    const visible = shares.map((share) => resyncDelay(true, share));
    const hidden = shares.map((share) => resyncDelay(false, share));
    expect(Math.max(...visible)).toBeLessThan(8_500);
    expect(busiest(visible, 1_000)).toBeLessThanOrEqual(TABS / 7);
    expect(busiest(hidden, 1_000)).toBeLessThanOrEqual(TABS / 25);
  });

  test("polls, retries, reconnects and session checks never fall in the same second", () => {
    const limits = [
      [pollDelay, 45_000, 75_000, TABS / 25],
      [retryDelay, 90_000, 150_000, TABS / 50],
      [reconnectDelay, 2_000, 6_000, TABS / 3],
      [sessionCheckDelay, 0, 3_000, TABS / 2],
    ] as const;
    for (const [delay, from, to, most] of limits) {
      const delays = shares.map(delay);
      expect(Math.min(...delays)).toBe(from);
      expect(Math.max(...delays)).toBeLessThanOrEqual(to);
      expect(busiest(delays, 1_000)).toBeLessThanOrEqual(most);
    }
  });
});
