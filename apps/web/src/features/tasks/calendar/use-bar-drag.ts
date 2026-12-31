import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import type { Task } from "@/api/generated/model/task";
import { edgeScrollDelta } from "@/features/tasks/board/board-model";
import { dueOf, movedDates, startOfTask } from "@/features/tasks/calendar/calendar-layout";
import { addDays, daysBetween } from "@/shared/lib/org-date";

const HOLD_MS = 280;
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 8;
const FIRST_TURN_MS = 650;
const NEXT_TURN_MS = 900;
const EDGE_INSIDE = 12;
const EDGE_OUTSIDE = 48;
const PULL_OUTSIDE = 24;
const SETTLE_MS = 180;
const NARROWEST = 28;

export type Grab = "move" | "end";
export type Lifted = {
  key: string;
  week: number;
  task: Task;
  grab: Grab;
  width: number;
  height: number;
};
type Point = { x: number; y: number };

export type BarDragOptions = {
  rootRef: RefObject<HTMLElement | null>;
  scrollRef: RefObject<HTMLElement | null>;
  markPlace: () => () => void;
  turn: ((by: 1 | -1) => void) | null;
  drop: (task: Task, start: string | null, due: string) => boolean;
  openMenu: (task: Task) => void;
};

const contains = (box: DOMRect, at: Point) =>
  at.x >= box.left && at.x < box.right && at.y >= box.top && at.y < box.bottom;
const segmentIn = (root: HTMLElement | null, key: string) =>
  root?.querySelector<HTMLElement>(`[data-seg="${CSS.escape(key)}"]`) ?? null;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useBarDrag(options: BarDragOptions) {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<{ stop: () => void } | null>(null);
  const settlingRef = useRef<Animation | null>(null);
  const swallowRef = useRef(false);
  const paintRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (lifted) paintRef.current?.();
  }, [lifted]);
  useEffect(
    () => () => {
      activeRef.current?.stop();
      settlingRef.current?.cancel();
    },
    [],
  );
  const { rootRef } = options;
  useEffect(() => {
    const root = rootRef.current;
    const keepStill = (event: TouchEvent) => {
      if (root?.dataset["dragging"] !== undefined) event.preventDefault();
    };
    root?.addEventListener("touchmove", keepStill, { passive: false });
    return () => root?.removeEventListener("touchmove", keepStill);
  }, [rootRef]);

  const [begin] = useState(() => {
    const settleBack = (key: string) => {
      const ghost = ghostRef.current;
      const { scrollRef, rootRef: root } = latest.current;
      const box = scrollRef.current?.getBoundingClientRect();
      const home = segmentIn(root.current, key)?.getBoundingClientRect();
      const seen = home && box && home.bottom > box.top && home.top < box.bottom;
      if (!ghost || !seen || reducedMotion()) return setLifted(null);
      const animation = ghost.animate(
        [
          { transform: ghost.style.transform },
          { transform: `translate(${home.left}px, ${home.top}px)` },
        ],
        { duration: SETTLE_MS, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" },
      );
      settlingRef.current = animation;
      animation.onfinish = () => {
        settlingRef.current = null;
        setLifted(null);
      };
    };

    return (event: PointerEvent, bar: HTMLElement, task: Task, movable: boolean) => {
      if (!event.isPrimary) return;
      swallowRef.current = false;
      const key = bar.dataset["seg"];
      const source = event.target;
      if (event.button !== 0 || event.ctrlKey || !key || !(source instanceof HTMLElement)) return;
      activeRef.current?.stop();
      if (settlingRef.current) {
        settlingRef.current.cancel();
        settlingRef.current = null;
        setLifted(null);
      }
      const grab: Grab = source.closest("[data-grip]") ? "end" : "move";
      const box = bar.getBoundingClientRect();
      const start: Point = { x: event.clientX, y: event.clientY };
      const goBack = latest.current.markPlace();
      const touch = event.pointerType !== "mouse";
      let at = start;
      let live = false;
      let pressed = false;
      let moved = false;
      let frame = 0;
      let over: string | null = null;
      let side = 0;
      let armed = false;
      let turnAt = 0;

      const scroller = () => latest.current.scrollRef.current;
      const rootOf = () => latest.current.rootRef.current;
      const dayCells = () => [
        ...(scroller()?.querySelectorAll<HTMLElement>('[role="gridcell"][data-day]') ?? []),
      ];
      const dayAt = (): string | null =>
        dayCells().find((cell) => contains(cell.getBoundingClientRect(), at))?.dataset["day"] ??
        null;
      const heldDay = dayAt() ?? dueOf(task);
      const aim = (day: string) =>
        movedDates(task, grab, daysBetween(grab === "end" ? dueOf(task) : heldDay, day), addDays);

      const highlight = (day: string | null) => {
        over = day;
        const to = day ? aim(day) : null;
        const from = to && startOfTask({ start_date: to.start, due_date: to.due });
        for (const cell of dayCells()) {
          const date = cell.dataset["day"] ?? "";
          cell.toggleAttribute("data-over", Boolean(to && from && date >= from && date <= to.due));
        }
      };
      const sideAt = (area: DOMRect): 0 | 1 | -1 => {
        const root = rootOf();
        if (!latest.current.turn || !root) return 0;
        for (const by of [-1, 1] as const) {
          const button = root.querySelector(`[data-turn="${by}"]`);
          if (button && contains(button.getBoundingClientRect(), at)) return by;
        }
        if (at.y < area.top || at.y > area.bottom) return 0;
        if (at.x > area.left - EDGE_OUTSIDE && at.x < area.left + EDGE_INSIDE) return -1;
        return at.x > area.right - EDGE_INSIDE && at.x < area.right + EDGE_OUTSIDE ? 1 : 0;
      };
      const showSide = (by: number) => {
        const root = rootOf();
        root
          ?.querySelectorAll("[data-turning]")
          .forEach((el) => el.removeAttribute("data-turning"));
        if (!by) return;
        root
          ?.querySelectorAll(`[data-turn="${by}"], [data-edge="${by}"]`)
          .forEach((el) => el.setAttribute("data-turning", ""));
      };

      const follow = () => {
        const ghost = ghostRef.current;
        if (!ghost) return;
        if (grab === "move") {
          ghost.style.transform = `translate(${box.left + at.x - start.x}px, ${box.top + at.y - start.y}px)`;
          ghost.style.visibility = "visible";
          return;
        }
        const area = scroller()?.getBoundingClientRect();
        const home = segmentIn(rootOf(), key);
        const rect = home?.getBoundingClientRect();
        const seen = home && rect && area && rect.bottom > area.top && rect.top < area.bottom;
        ghost.style.visibility = seen ? "visible" : "hidden";
        if (!seen) return;
        const row = home.closest("[data-week]")?.getBoundingClientRect() ?? rect;
        const end =
          at.y >= row.bottom
            ? row.right
            : at.y < row.top
              ? 0
              : Math.min(at.x + box.right - start.x, row.right);
        ghost.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
        ghost.style.width = `${Math.max(end - rect.left, NARROWEST)}px`;
      };

      const watch = () => {
        const scroll = scroller();
        if (!scroll) return stop();
        const whole = scroll.getBoundingClientRect();
        const head = scroll.querySelector("[data-weekdays]")?.getBoundingClientRect().height ?? 0;
        const area = new DOMRect(
          whole.left,
          whole.top + head,
          scroll.clientWidth,
          whole.height - head,
        );
        const across = at.x >= area.left && at.x <= area.right;
        const near = at.y > area.top - PULL_OUTSIDE && at.y < area.bottom + PULL_OUTSIDE;
        const pull = across && near ? edgeScrollDelta(at.y, area.top, area.bottom) : 0;
        if (!pull || (at.y - start.y) * pull > EDGE_INSIDE * Math.abs(pull)) armed = true;
        if (armed && pull) scroll.scrollTop += pull;
        highlight(contains(area, at) ? dayAt() : null);
        if (grab === "end") follow();
        const next = sideAt(area);
        const now = performance.now();
        if (next !== side) {
          side = next;
          turnAt = now + FIRST_TURN_MS;
          showSide(side);
        } else if (next !== 0 && now >= turnAt) {
          turnAt = now + NEXT_TURN_MS;
          latest.current.turn?.(next);
        }
        frame = requestAnimationFrame(watch);
      };
      const lift = () => {
        pressed = true;
        const root = rootOf();
        if (!movable || !root) return;
        live = true;
        root.dataset["dragging"] = "";
        paintRef.current = follow;
        const week = Number(key.split("/")[1]);
        setLifted({ key, week, task, grab, width: box.width, height: box.height });
        frame = requestAnimationFrame(watch);
      };
      const move = (x: number, y: number) => {
        at = { x, y };
        if (live) follow();
        if (Math.hypot(x - start.x, y - start.y) > (touch ? TOUCH_SLOP : MOUSE_SLOP)) moved = true;
        if (live || !moved) return;
        if (touch) return stop();
        if (pressed) return;
        swallowRef.current = true;
        lift();
      };
      const letGo = () => {
        window.clearTimeout(hold);
        cancelAnimationFrame(frame);
        highlight(null);
        showSide(0);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("blur", stop);
        source.removeEventListener("touchmove", onTouchMove);
        source.removeEventListener("touchcancel", stop);
        const root = rootOf();
        if (root) delete root.dataset["dragging"];
        activeRef.current = null;
      };
      const stop = () => {
        letGo();
        if (!live) return;
        goBack();
        setLifted(null);
      };
      const release = () => {
        const day = over;
        letGo();
        if (touch && pressed) swallowRef.current = true;
        if (pressed && !moved) {
          setLifted(null);
          if (touch) latest.current.openMenu(task);
          return;
        }
        if (!live) return;
        const to = day ? aim(day) : null;
        if (to && to.due !== task.due_date && latest.current.drop(task, to.start, to.due)) {
          setLifted(null);
          return;
        }
        goBack();
        if (grab === "end") setLifted(null);
        else settleBack(key);
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId === event.pointerId) move(ev.clientX, ev.clientY);
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId === event.pointerId) release();
      };
      const onTouchMove = (ev: TouchEvent) => {
        if (live) ev.preventDefault();
        const finger = ev.touches[0];
        if (finger) move(finger.clientX, finger.clientY);
      };
      const onTouchEnd = (ev: TouchEvent) => {
        if (pressed) ev.preventDefault();
        if (activeRef.current === own) release();
      };
      const onKey = (ev: KeyboardEvent) => {
        if (!live) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === "Escape") stop();
      };
      const own = { stop };
      const hold = touch ? window.setTimeout(lift, HOLD_MS) : 0;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", stop);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("blur", stop);
      if (touch) {
        source.addEventListener("touchmove", onTouchMove, { passive: false });
        source.addEventListener("touchend", onTouchEnd, { once: true, passive: false });
        source.addEventListener("touchcancel", stop);
      }
      activeRef.current = own;
    };
  });

  const [takeSwallowedClick] = useState(() => (clicks: number) => {
    const swallowed = swallowRef.current && clicks > 0;
    swallowRef.current = false;
    return swallowed;
  });
  const [isPressing] = useState(() => () => activeRef.current !== null);

  return { lifted, ghostRef, begin, takeSwallowedClick, isPressing };
}
