import type { KeyboardEvent } from "react";

const STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};
const FROM_ADD = 2000;

export type Stop = { week: number; from: number; to: number; lane: number };

export function dayStep(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return 0;
  return STEPS[event.key] ?? 0;
}

function nearest<T extends Stop>(stops: readonly T[], score: (stop: T) => number): T | undefined {
  return stops.toSorted((a, b) => score(a) - score(b) || a.from - b.from)[0];
}

export function nextStop<T extends Stop>(
  stops: readonly T[],
  me: T,
  step: number,
  lanes: { add: number; more: number },
): T | undefined {
  if (Math.abs(step) === 1) {
    const column = step > 0 ? me.to + 1 : me.from - 1;
    const week = column > 6 ? me.week + 1 : column < 0 ? me.week - 1 : me.week;
    const day = column > 6 ? 0 : column < 0 ? 6 : column;
    const there = stops.filter((s) => s.week === week && s.from <= day && s.to >= day);
    const away = (s: T) => (s.lane === lanes.add && me.lane !== lanes.add ? FROM_ADD : 0);
    return nearest(there, (s) => Math.abs(s.lane - me.lane) + away(s));
  }
  const way = Math.sign(step);
  const single = (s: T) => s.lane === lanes.add || s.lane === lanes.more;
  const beyond = stops.filter(
    (s) =>
      s.week === me.week &&
      (s.lane - me.lane) * way > 0 &&
      (single(s) ? s.from === me.from : s.from <= me.to && s.to >= me.from),
  );
  const next = stops.filter(
    (s) => s.week === me.week + way && s.from <= me.from && s.to >= me.from,
  );
  return nearest(beyond.length > 0 ? beyond : next, (s) => s.lane * way);
}

export function stepBetweenStops(
  event: KeyboardEvent<HTMLElement>,
  root: HTMLElement | null,
  lanes: { add: number; more: number },
): void {
  const step = dayStep(event);
  if (!step || !root) return;
  event.preventDefault();
  const stops = [...root.querySelectorAll<HTMLElement>("[data-stop]")].map((element) => {
    const [week = 0, from = 0, to = 0, lane = 0] = (element.dataset["at"] ?? "")
      .split(",")
      .map(Number);
    return { element, week, from, to, lane };
  });
  const me = stops.find(({ element }) => element === event.currentTarget);
  if (me) nextStop(stops, me, step, lanes)?.element.focus();
}
