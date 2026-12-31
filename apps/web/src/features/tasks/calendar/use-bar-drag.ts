import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import type { Task } from "@/api/generated/model/task";
import { edgeScrollDelta } from "@/features/tasks/board/board-model";
import {
  contains,
  reducedMotion,
  useBarPress,
  useStillWhileDragging,
  type Point,
} from "@/features/tasks/calendar/bar-press";
import { dueOf, movedDates, startOfTask } from "@/features/tasks/calendar/calendar-layout";
import { addDays, daysBetween } from "@/shared/lib/org-date";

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

export type BarDragOptions = {
  rootRef: RefObject<HTMLElement | null>;
  scrollRef: RefObject<HTMLElement | null>;
  markPlace: () => () => void;
  turn: ((by: 1 | -1) => void) | null;
  drop: (task: Task, start: string | null, due: string) => boolean;
  openMenu: (task: Task) => void;
};

const segmentIn = (root: HTMLElement | null, key: string) =>
  root?.querySelector<HTMLElement>(`[data-seg="${CSS.escape(key)}"]`) ?? null;

export function useBarDrag(options: BarDragOptions) {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const { press, takeSwallowedClick, isPressing } = useBarPress();
  const settlingRef = useRef<Animation | null>(null);
  const paintRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    if (lifted) paintRef.current?.();
  }, [lifted]);
  useEffect(() => () => settlingRef.current?.cancel(), []);
  useStillWhileDragging(options.rootRef);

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

    const stepsFor = (
      source: HTMLElement,
      start: Point,
      bar: HTMLElement,
      task: Task,
      movable: boolean,
    ) => {
      const key = bar.dataset["seg"];
      if (!key) return null;
      if (settlingRef.current) {
        settlingRef.current.cancel();
        settlingRef.current = null;
        setLifted(null);
      }
      const grab: Grab = source.closest("[data-grip]") ? "end" : "move";
      const box = bar.getBoundingClientRect();
      const goBack = latest.current.markPlace();
      let at = start;
      let frame = 0;
      let over: string | null = null;
      let landed: string | null = null;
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
        if (!scroll) return;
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
      return {
        lift: () => {
          const root = rootOf();
          if (!movable || !root) return false;
          root.dataset["dragging"] = "";
          paintRef.current = follow;
          const week = Number(key.split("/")[1]);
          setLifted({ key, week, task, grab, width: box.width, height: box.height });
          frame = requestAnimationFrame(watch);
          return true;
        },
        move: (next: Point) => {
          at = next;
          follow();
        },
        end: () => {
          landed = over;
          cancelAnimationFrame(frame);
          highlight(null);
          showSide(0);
          const root = rootOf();
          if (root) delete root.dataset["dragging"];
        },
        cancel: () => {
          goBack();
          setLifted(null);
        },
        hold: () => {
          setLifted(null);
          latest.current.openMenu(task);
        },
        drop: () => {
          const to = landed ? aim(landed) : null;
          if (to && to.due !== task.due_date && latest.current.drop(task, to.start, to.due)) {
            setLifted(null);
            return;
          }
          goBack();
          if (grab === "end") setLifted(null);
          else settleBack(key);
        },
      };
    };

    return (event: PointerEvent, bar: HTMLElement, task: Task, movable: boolean) =>
      press(event, (source) =>
        stepsFor(source, { x: event.clientX, y: event.clientY }, bar, task, movable),
      );
  });

  return { lifted, ghostRef, begin, takeSwallowedClick, isPressing };
}
