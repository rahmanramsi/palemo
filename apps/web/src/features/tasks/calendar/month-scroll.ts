import {
  clampWeek,
  FIRST_WEEK,
  LAST_WEEK,
  monthsInWeek,
} from "@/features/tasks/calendar/calendar-dates";

const SPAN = 520;
const AHEAD = 4;
export const MONTH_ROWS = 5;
const STILL_MS = 140;
const GLIDE_MS = 260;
const TITLE_MARGIN = 0.1;
const SMALLEST_DAY_REM = 1.5;

export type RowSize = { row: number; slots: number; day: number; lane: number; view: number };
export type Spot = { week: number; offset: number; month: string };
export type Landing = Spot & { show?: number };
export type Rest = { month: string; week: number; first: number; last: number };
export type RowExtra = ReadonlyMap<number, number>;

export type Geometry = {
  first: number;
  last: number;
  size: RowSize | null;
  extra: RowExtra;
  total: number;
  heightOf: (week: number) => number;
  topOf: (week: number) => number;
  weekAt: (y: number) => { week: number; offset: number };
};

export type MonthView = {
  geometry: Geometry;
  month: string;
  range: readonly [first: number, last: number];
  rest: Rest;
};

const noExtra: RowExtra = new Map();

export function monthGeometry(base: number, size: RowSize | null, extra: RowExtra): Geometry {
  const first = Math.max(base - SPAN, FIRST_WEEK);
  const last = Math.min(base + SPAN, LAST_WEEK);
  const row = size?.row ?? 0;
  const taller = [...extra]
    .filter(([week, by]) => week >= first && week <= last && by > 0)
    .toSorted((a, b) => a[0] - b[0]);
  const heightOf = (week: number) => row + (extra.get(week) ?? 0);
  const topOf = (week: number) =>
    (week - first) * row + taller.reduce((sum, [at, by]) => (at < week ? sum + by : sum), 0);
  const weekAt = (y: number) => {
    let left = Math.max(0, y);
    let from = first;
    for (const [week, by] of taller) {
      const before = (week - from) * row;
      if (left < before) break;
      left -= before;
      if (left < row + by) return { week, offset: left };
      left -= row + by;
      from = week + 1;
    }
    const rows = row > 0 ? Math.floor(left / row) : 0;
    return { week: from + rows, offset: left - rows * row };
  };
  return { first, last, size, extra, heightOf, topOf, weekAt, total: topOf(last + 1) };
}

export function leadingMonth(
  geometry: Geometry,
  shown: { top: number; view: number; from: number; to: number },
  current: string,
): string {
  const seen = new Map<string, number>();
  for (let week = shown.from; week <= shown.to; week++) {
    const top = geometry.topOf(week);
    const bottom = Math.min(shown.top + shown.view, top + geometry.heightOf(week));
    const height = bottom - Math.max(shown.top, top);
    for (const [month, days] of monthsInWeek(week)) {
      seen.set(month, (seen.get(month) ?? 0) + height * days);
    }
  }
  let best = current;
  let most = seen.get(current) ?? 0;
  const lead = TITLE_MARGIN * shown.view * 7;
  for (const [month, area] of seen) {
    if (area > (best === current ? most + lead : most)) {
      best = month;
      most = area;
    }
  }
  return best;
}

export function topToShow(geometry: Geometry, from: number, week: number): number {
  const view = geometry.size?.view ?? 0;
  if (geometry.topOf(week + 1) - from <= view) return from;
  let first = week;
  while (geometry.topOf(week + 1) - geometry.topOf(first - 1) <= view) first--;
  return Math.max(from, geometry.topOf(first));
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function rowSize(
  view: number,
  {
    day,
    lane,
    slots,
    smallestDay,
  }: { day: number; lane: number; slots: number; smallestDay: number },
): RowSize {
  const lanes = slots * lane + 2;
  const fitting = Math.floor(view / MONTH_ROWS);
  const row = fitting >= smallestDay + lanes ? fitting : Math.ceil(day + lanes);
  const head = Math.min(day, row - lanes);
  return { row, slots: Math.floor((row - head - 2) / lane + 0.02), day: head, lane, view };
}

function readSize(element: HTMLElement): RowSize {
  const style = getComputedStyle(element);
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const number = (name: string) => parseFloat(style.getPropertyValue(name));
  const day = number("--day-h") * rem;
  const lane = number("--lane-h") * rem;
  const view = element.clientHeight - number("--head-h") * rem;
  const smallestDay = SMALLEST_DAY_REM * rem;
  return rowSize(view, { day, lane, slots: number("--slots"), smallestDay });
}

const sameSize = (a: RowSize, b: RowSize) =>
  (Object.keys(a) as (keyof RowSize)[]).every((key) => a[key] === b[key]);

export type MonthScrollEvents = {
  isPressing: () => boolean;
  onStop: (rest: Rest) => void;
};

const quiet: MonthScrollEvents = { isPressing: () => false, onStop: () => {} };

export function createMonthScroll(begin: Landing, thisWeek: number) {
  let events = quiet;
  const originFor = (week: number) => (Math.abs(week - thisWeek) <= SPAN / 2 ? thisWeek : week);
  let element: HTMLElement | null = null;
  let base = originFor(begin.week);
  let anchor: Landing = begin;
  let hold: Spot | null = null;
  let goal: Landing | null = null;
  let placed: Geometry | null = null;
  let stopTimer = 0;
  let glideFrame = 0;
  let view: MonthView = {
    geometry: monthGeometry(base, null, noExtra),
    month: begin.month,
    range: [begin.week - AHEAD, begin.week + MONTH_ROWS + AHEAD],
    rest: {
      month: begin.month,
      week: begin.week,
      first: begin.week,
      last: begin.week + MONTH_ROWS - 1,
    },
  };
  const listeners = new Set<() => void>();
  const update = (change: Partial<MonthView>) => {
    view = { ...view, ...change };
    listeners.forEach((listener) => listener());
  };

  const cancelGlide = () => {
    cancelAnimationFrame(glideFrame);
    goal = null;
  };

  const visible = () => {
    const { geometry } = view;
    const y = element?.scrollTop ?? 0;
    const height = geometry.size?.view ?? 0;
    const top = geometry.weekAt(y);
    const low = geometry.weekAt(y + height - 1);
    const first = top.offset > 1 ? top.week + 1 : top.week;
    const last = geometry.topOf(low.week + 1) <= y + height + 1 ? low.week : low.week - 1;
    return { y, height, top, low, first, last: Math.max(first, last) };
  };

  const stop = () => {
    window.clearTimeout(stopTimer);
    if (!view.geometry.size || !element) return;
    if (events.isPressing() || goal) {
      stopTimer = window.setTimeout(stop, STILL_MS);
      return;
    }
    const { top, first, last } = visible();
    const nextRow = top.offset > view.geometry.heightOf(top.week) / 2;
    const rest: Rest = {
      month: view.month,
      week: nextRow ? top.week + 1 : top.week,
      first,
      last,
    };
    const same = (Object.keys(rest) as (keyof Rest)[]).every((key) => rest[key] === view.rest[key]);
    if (!same) update({ rest });
    if (Math.abs(top.week - base) > SPAN / 2) {
      base = originFor(top.week);
      update({ geometry: monthGeometry(base, view.geometry.size, view.geometry.extra) });
    }
    events.onStop(rest);
  };

  const read = () => {
    const { geometry, range } = view;
    if (!geometry.size || !element) return;
    const { y, height, top, low } = visible();
    if (hold) {
      const from = geometry.topOf(hold.week) + hold.offset;
      if (Math.abs(from - y) >= geometry.size.row / 2) hold = null;
    }
    const month =
      hold?.month ??
      leadingMonth(geometry, { top: y, view: height, from: top.week, to: low.week }, view.month);
    anchor = { ...top, month };
    const outside = top.week - 1 < range[0] || low.week + 1 > range[1];
    if (outside) update({ month, range: [top.week - AHEAD, low.week + AHEAD] });
    else if (month !== view.month) update({ month });
    window.clearTimeout(stopTimer);
    stopTimer = window.setTimeout(stop, STILL_MS);
  };

  const targetOf = (to: Landing) => {
    const { geometry } = view;
    const y = geometry.topOf(to.week) + Math.min(to.offset, geometry.heightOf(to.week) - 1);
    if (to.show === undefined) return Math.round(Math.max(0, y));
    return Math.round(topToShow(geometry, y, to.show));
  };

  const land = (to: Landing) => {
    if (!element) return;
    element.scrollTop = targetOf(to);
    hold = { ...view.geometry.weekAt(element.scrollTop), month: to.month };
    read();
  };

  const go = (asked: Landing, smooth = false) => {
    cancelGlide();
    const to = { ...asked, week: clampWeek(asked.week) };
    const { geometry } = view;
    const near = to.week - MONTH_ROWS >= geometry.first && to.week + MONTH_ROWS <= geometry.last;
    if (placed !== geometry || !near) {
      anchor = to;
      placed = null;
      const moved = originFor(to.week) !== base;
      if (moved) base = originFor(to.week);
      update({
        month: to.month,
        ...(moved ? { geometry: monthGeometry(base, geometry.size, geometry.extra) } : {}),
      });
      return;
    }
    if (!element) return;
    const scroller = element;
    const began = scroller.scrollTop;
    const far = Math.abs(targetOf(to) - began) > 2 * (view.geometry.size?.view ?? 0);
    if (!smooth || far || reducedMotion()) return land(to);
    hold = null;
    goal = to;
    const since = performance.now();
    let last = began;
    const step = (now: number) => {
      if (Math.abs(scroller.scrollTop - last) > 1) return cancelGlide();
      const part = Math.min(Math.max((now - since) / GLIDE_MS, 0), 1);
      if (part === 1) {
        goal = null;
        return land(to);
      }
      scroller.scrollTop = began + (targetOf(to) - began) * (1 - (1 - part) ** 3);
      last = scroller.scrollTop;
      read();
      glideFrame = requestAnimationFrame(step);
    };
    glideFrame = requestAnimationFrame(step);
  };

  const settle = (drawn: Geometry) => {
    const { geometry } = view;
    if (drawn !== geometry) return;
    const was = placed;
    if (!geometry.size || !element) {
      placed = null;
      return;
    }
    if (was === geometry) return;
    placed = geometry;
    if (!was?.size) return land(anchor);
    const { week, offset, month } = anchor;
    const shrink = (was.extra.get(week) ?? 0) - (geometry.extra.get(week) ?? 0);
    const sameRow = was.size.row === geometry.size.row;
    const scaled = sameRow ? offset : Math.round((offset * geometry.size.row) / was.size.row);
    const moved = shrink > 0 ? Math.max(0, scaled - shrink) : scaled;
    const kept = Math.min(moved, geometry.heightOf(week) - 1);
    const by = geometry.topOf(week) + kept - was.topOf(week) - offset;
    if (by) element.scrollTop += by;
    if (hold) hold = { week, offset: kept, month };
    if (by || was.size !== geometry.size) read();
  };

  const attach = (scroller: HTMLElement) => {
    element = scroller;
    const measure = () => {
      const size = readSize(scroller);
      const known = view.geometry.size;
      if (known && sameSize(known, size)) return;
      update({ geometry: monthGeometry(base, size, view.geometry.extra) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    const interrupts = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const name of interrupts) {
      scroller.addEventListener(name, cancelGlide, { passive: true });
    }
    scroller.addEventListener("scroll", read, { passive: true });
    return () => {
      observer.disconnect();
      for (const name of interrupts) scroller.removeEventListener(name, cancelGlide);
      scroller.removeEventListener("scroll", read);
      cancelGlide();
      window.clearTimeout(stopTimer);
      element = null;
      placed = null;
      view = { ...view, geometry: monthGeometry(base, null, view.geometry.extra) };
    };
  };

  const setExtra = (extra: RowExtra) => {
    const known = view.geometry.extra;
    if (known.size === extra.size && [...extra].every(([week, by]) => known.get(week) === by)) {
      return;
    }
    update({ geometry: monthGeometry(base, view.geometry.size, extra) });
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    view: () => view,
    listen: (next: MonthScrollEvents) => {
      events = next;
    },
    attach,
    settle,
    setExtra,
    go,
    visible,
    spot: () => anchor,
    heading: () => goal?.month ?? view.month,
    finish: () => {
      const to = goal;
      cancelGlide();
      if (to) land(to);
      return view.month;
    },
  };
}
