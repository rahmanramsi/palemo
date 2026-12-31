import { flushSync } from "react-dom";

import type { TimelineSpot } from "@/features/projects/timeline/timeline-session";
import {
  DAY_WIDTH,
  HALF_CANVAS_DAYS,
  mondayNo,
  turnedDay,
} from "@/features/projects/timeline/timeline-dates";
import { clampDay, type TimelineScale } from "@/features/projects/timeline/timeline-days";
import { reducedMotion } from "@/features/tasks/calendar/bar-press";

const STILL_MS = 140;
const REDRAW_X = 240;
const REDRAW_Y = 120;
const BARE_X = 560;
const BARE_Y = 380;
const RECENTRE_AT = 0.7;
const GLIDE_VIEWS = 2.5;
const ALMOST_A_DAY = 0.2;
export const TODAY_AT = 0.25;

export type TimelineView = {
  scale: TimelineScale;
  px: number;
  start: number;
  end: number;
  side: number;
  lane: number;
  head: number;
  left: number;
  top: number;
  width: number;
  height: number;
};
export type Landing = { day: number; at: "start" | "today" };
type Focus = { day: number; at: number };
type Goal = { day: number; today: boolean };
type Listener = {
  isPressing: () => boolean;
  onRest: (day: number, atToday: boolean) => void;
};

export function createTimelineScroll(options: {
  scale: TimelineScale;
  today: number;
  landing: Landing;
  spot: TimelineSpot | null;
}) {
  const { today } = options;
  const firstDay = options.spot?.day ?? options.landing.day;
  let element: HTMLElement | null = null;
  let base = mondayNo(clampDay(Math.floor(firstDay)));
  let view: TimelineView = {
    scale: options.scale,
    px: DAY_WIDTH[options.scale],
    start: base - HALF_CANVAS_DAYS,
    end: base + HALF_CANVAS_DAYS,
    side: 200,
    lane: 36,
    head: 56,
    left: 0,
    top: options.spot?.top ?? 0,
    width: 0,
    height: 0,
  };
  let focus: Focus | null = null;
  let goal: Goal | null = null;
  let timer = 0;
  let sentLeft: number | null = null;
  let listener: Listener = { isPressing: () => false, onRest: () => {} };
  const listeners = new Set<() => void>();

  const emit = () => listeners.forEach((notify) => notify());
  const set = (next: Partial<TimelineView>) => {
    view = { ...view, ...next };
    emit();
  };
  const x = (day: number) => (day - view.start) * view.px;
  const room = () => (element?.clientWidth ?? 0) - view.side;
  const dayAtLeft = () => view.start + (element?.scrollLeft ?? view.left) / view.px;
  const firstWholeDay = () => Math.ceil(dayAtLeft() - ALMOST_A_DAY);
  const measured = () => ({
    left: element?.scrollLeft ?? 0,
    top: element?.scrollTop ?? 0,
    width: element?.clientWidth ?? 0,
    height: element?.clientHeight ?? 0,
  });

  const settle = () => {
    if (!element) return;
    if (listener.isPressing()) {
      timer = window.setTimeout(settle, STILL_MS);
      return;
    }
    const reached = goal;
    goal = null;
    if (reached && !reached.today) element.scrollLeft = x(reached.day);
    set(measured());
    const left = dayAtLeft();
    const day = reached && !reached.today ? reached.day : firstWholeDay();
    const isSame = sentLeft !== null && Math.abs(left - sentLeft) * view.px < 1;
    if (!isSame) {
      sentLeft = left;
      listener.onRest(day, reached?.today === true);
    }
    recentre(left + room() / 2 / view.px);
  };
  const recentre = (middle: number) => {
    if (Math.abs(middle - base) <= HALF_CANVAS_DAYS * RECENTRE_AT) return;
    const next = mondayNo(clampDay(Math.round(middle)));
    if (next === base) return;
    focus = { day: dayAtLeft(), at: 0 };
    moveBase(next);
  };
  const moveBase = (next: number) => {
    base = next;
    set({ start: base - HALF_CANVAS_DAYS, end: base + HALF_CANVAS_DAYS });
  };
  const wait = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(settle, STILL_MS);
  };
  const read = () => {
    if (!element) return;
    const next = measured();
    const byX = Math.abs(next.left - view.left);
    const byY = Math.abs(next.top - view.top);
    const resized = next.width !== view.width || next.height !== view.height;
    if (byX > REDRAW_X || byY > REDRAW_Y || resized) {
      if (byX > BARE_X || byY > BARE_Y) flushSync(() => set(next));
      else set(next);
    }
    wait();
  };
  const measure = () => {
    if (!element) return;
    const style = getComputedStyle(element);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const size = (name: string) => Math.round(parseFloat(style.getPropertyValue(name)) * rem);
    set({ side: size("--side"), lane: size("--lane"), head: size("--head"), ...measured() });
  };
  const jump = (day: number, at: number, smooth: boolean) => {
    if (!element) return;
    if (Math.abs(day - base) > HALF_CANVAS_DAYS * 0.8) {
      focus = { day, at };
      moveBase(mondayNo(clampDay(day)));
      return;
    }
    const left = x(day) - at;
    const glides = smooth && Math.abs(left - element.scrollLeft) < room() * GLIDE_VIEWS;
    element.scrollTo({ left, behavior: glides && !reducedMotion() ? "smooth" : "instant" });
    if (!glides) read();
    wait();
  };

  return {
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    view: () => view,
    listen: (next: Listener) => {
      listener = next;
    },
    attach: (next: HTMLElement) => {
      element = next;
      const { top } = view;
      measure();
      const at = options.spot || options.landing.at === "start" ? 0 : room() * TODAY_AT;
      next.scrollTop = top;
      next.scrollLeft = x(firstDay) - at;
      sentLeft = dayAtLeft();
      set(measured());
      const byHand = () => {
        goal = null;
      };
      const hands = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
      hands.forEach((name) => next.addEventListener(name, byHand, { passive: true }));
      next.addEventListener("scroll", read, { passive: true });
      const observer = new ResizeObserver(measure);
      observer.observe(next);
      return () => {
        view = { ...view, left: next.scrollLeft, top: next.scrollTop };
        observer.disconnect();
        window.clearTimeout(timer);
        next.removeEventListener("scroll", read);
        hands.forEach((name) => next.removeEventListener(name, byHand));
        element = null;
      };
    },
    placeAfterDraw: () => {
      if (!element || !focus) return;
      element.scrollLeft = x(focus.day) - focus.at;
      focus = null;
      set(measured());
      wait();
    },
    rescale: (scale: TimelineScale, dated: boolean) => {
      if (scale === view.scale) return;
      const now = x(today) - (element?.scrollLeft ?? 0);
      const middle = room() / 2;
      const px = DAY_WIDTH[scale];
      focus =
        now >= 0 && now <= room()
          ? { day: today + 0.5, at: now + view.px / 2 }
          : { day: dayAtLeft() + middle / view.px, at: middle };
      goal = null;
      sentLeft = dated ? null : focus.day - focus.at / px;
      set({ scale, px });
    },
    turn: (by: 1 | -1) => {
      const from = goal && !goal.today ? goal.day : firstWholeDay();
      const day = turnedDay(view.scale, from, by);
      goal = { day, today: false };
      jump(day, 0, true);
    },
    goToday: () => {
      goal = { day: today, today: true };
      jump(today, room() * TODAY_AT, true);
    },
    goTo: (day: number) => {
      goal = null;
      jump(day, 0, false);
      if (!focus) sentLeft = dayAtLeft();
    },
    reveal: (from: number, to: number, row: number) => {
      if (!element) return;
      const top = row * view.lane;
      if (top < element.scrollTop) element.scrollTop = top;
      else if (top + view.lane + view.head > element.scrollTop + element.clientHeight) {
        element.scrollTop = top + view.lane + view.head - element.clientHeight;
      }
      const margin = 24;
      const isSeen =
        x(to + 1) > element.scrollLeft + margin && x(from) < element.scrollLeft + room() - margin;
      if (!isSeen) element.scrollLeft = x(from) - room() * TODAY_AT;
    },
    dayAt: (clientX: number) => {
      if (!element) return view.start;
      const into = clientX - element.getBoundingClientRect().left - view.side + element.scrollLeft;
      return view.start + Math.floor(into / view.px);
    },
    addDay: () => {
      const now = x(today) - (element?.scrollLeft ?? 0);
      return now >= 0 && now < room() - 80 ? today : firstWholeDay();
    },
    spot: (): TimelineSpot => ({ day: dayAtLeft(), top: element?.scrollTop ?? view.top }),
    putBack: ({ day, top }: TimelineSpot) => {
      if (!element) return;
      element.scrollLeft = x(day);
      element.scrollTop = top;
    },
  };
}

export type TimelineScroll = ReturnType<typeof createTimelineScroll>;
