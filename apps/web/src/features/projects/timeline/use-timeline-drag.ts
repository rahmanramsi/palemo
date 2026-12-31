import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

import type { Task } from "@/api/generated/model/task";
import {
  aimedDates,
  datesFromDay,
  type TimelineDates,
  type TimelineGrab,
} from "@/features/projects/timeline/timeline-dates";
import { dateAt, dayNo } from "@/features/projects/timeline/timeline-days";
import type { TimelineRow } from "@/features/projects/timeline/timeline-rows";
import type { TimelineScroll } from "@/features/projects/timeline/timeline-scroll";
import { edgeScrollDelta } from "@/features/tasks/board/board-model";
import {
  contains,
  reducedMotion,
  useBarPress,
  useStillWhileDragging,
  type Point,
} from "@/features/tasks/calendar/bar-press";

const ARMED_AFTER = 12;
const SETTLE_MS = 160;
const GHOST_OFFSET = 16;

export type DayRange = { from: number; to: number };
export type Lifted = { key: string; grab: TimelineGrab } | { undated: Task };
type Placed = { task: Task; dates: TimelineDates };

export type TimelineDragOptions = {
  rootRef: RefObject<HTMLElement | null>;
  scrollRef: RefObject<HTMLElement | null>;
  scroll: TimelineScroll;
  drop: (task: Task, dates: TimelineDates) => boolean;
  openMenu: (row: TimelineRow) => void;
};

const daysOf = ({ start, due }: TimelineDates): DayRange => {
  const to = dayNo(due);
  return { from: start && start <= due ? dayNo(start) : to, to };
};

const barIn = (root: HTMLElement | null, key: string) =>
  root?.querySelector<HTMLElement>(`[data-bar="${CSS.escape(key)}"]`) ?? null;
const fillIn = (bar: HTMLElement | null) => bar?.querySelector<HTMLElement>("[data-fill]") ?? null;

export function useTimelineDrag(options: TimelineDragOptions) {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const { press, takeSwallowedClick, isPressing } = useBarPress();
  const [lifted, setLifted] = useState<Lifted | null>(null);
  const [range, setRange] = useState<DayRange | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const paintRef = useRef<(() => void) | null>(null);
  useStillWhileDragging(options.rootRef);
  useEffect(() => {
    if (lifted && "undated" in lifted) paintRef.current?.();
  }, [lifted]);

  const [begin] = useState(() => {
    const rootOf = () => latest.current.rootRef.current;
    const areaOf = () => {
      const element = latest.current.scrollRef.current;
      const { side, head } = latest.current.scroll.view();
      const box = element?.getBoundingClientRect() ?? new DOMRect();
      return new DOMRect(
        box.left + side,
        box.top + head,
        Math.max(0, (element?.clientWidth ?? 0) - side),
        Math.max(0, (element?.clientHeight ?? 0) - head),
      );
    };
    const mark = (next: DayRange | null) =>
      setRange((now) => (now?.from === next?.from && now?.to === next?.to ? now : next));

    const dragLoop = (start: Point, watch: (at: Point) => void, inside: (at: Point) => boolean) => {
      let at = start;
      let frame = 0;
      let armed = false;
      const run = () => {
        const element = latest.current.scrollRef.current;
        if (!element) return;
        const area = areaOf();
        const pull = inside(at) ? edgeScrollDelta(at.x, area.left, area.right) : 0;
        if (!pull || (at.x - start.x) * pull > ARMED_AFTER * Math.abs(pull)) armed = true;
        if (armed && pull) element.scrollLeft += pull;
        watch(at);
        frame = requestAnimationFrame(run);
      };
      return {
        run: () => {
          frame = requestAnimationFrame(run);
        },
        move: (next: Point) => {
          at = next;
        },
        at: () => at,
        stop: () => cancelAnimationFrame(frame),
      };
    };
    const release = () => {
      const root = rootOf();
      if (root) delete root.dataset["dragging"];
    };

    const bar = (event: PointerEvent, row: TimelineRow, movable: boolean) =>
      press(event, (source) => {
        const { scroll, scrollRef } = latest.current;
        const grip = source.closest<HTMLElement>("[data-grip]")?.dataset["grip"];
        const grab: TimelineGrab = grip === "start" || grip === "end" ? grip : "move";
        const spot = scroll.spot();
        const start: Point = { x: event.clientX, y: event.clientY };
        const startLeft = scrollRef.current?.scrollLeft ?? 0;
        const { px } = scroll.view();
        const width = (row.to - row.from + 1) * px;
        let days = 0;

        const draw = (at: Point) => {
          const element = barIn(rootOf(), row.key);
          const fill = fillIn(element);
          if (!element || !fill) return;
          const by = at.x - start.x + (scrollRef.current?.scrollLeft ?? 0) - startLeft;
          days = Math.round(by / px);
          if (grab === "move") element.style.transform = `translateX(${by}px)`;
          else {
            const cut = grab === "start" ? Math.min(by, width - px) : Math.max(by, px - width);
            if (grab === "start") element.style.transform = `translateX(${cut}px)`;
            fill.style.width = `${width + (grab === "start" ? -cut : cut)}px`;
          }
          mark(daysOf(aimedDates(row.task, grab, days)));
        };
        const undraw = (to: DayRange) => {
          const element = barIn(rootOf(), row.key);
          const fill = fillIn(element);
          if (element) element.style.transform = "";
          if (fill) fill.style.width = `${(to.to - to.from + 1) * px}px`;
        };
        const glide = (from: DOMRect | undefined) => {
          const element = barIn(rootOf(), row.key);
          if (!element || !from || grab !== "move" || reducedMotion()) return;
          const by = from.left - element.getBoundingClientRect().left;
          if (!by) return;
          element.animate([{ transform: `translateX(${by}px)` }, { transform: "none" }], {
            duration: SETTLE_MS,
            easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          });
        };
        const loop = dragLoop(start, draw, () => true);
        return {
          lift: () => {
            const root = rootOf();
            if (!movable || !root) return false;
            root.dataset["dragging"] = grab;
            setPlaced(null);
            setLifted({ key: row.key, grab });
            mark(row);
            loop.run();
            return true;
          },
          move: loop.move,
          end: () => {
            loop.stop();
            release();
          },
          cancel: () => {
            undraw(row);
            scroll.putBack(spot);
            setLifted(null);
            setRange(null);
          },
          hold: () => {
            undraw(row);
            setLifted(null);
            setRange(null);
            latest.current.openMenu(row);
          },
          drop: () => {
            draw(loop.at());
            const from = barIn(rootOf(), row.key)?.getBoundingClientRect();
            const dates = aimedDates(row.task, grab, days);
            const changed = latest.current.drop(row.task, dates);
            flushSync(() => {
              if (changed) setPlaced({ task: row.task, dates });
              setLifted(null);
              setRange(null);
            });
            undraw(changed ? daysOf(dates) : row);
            glide(from);
          },
        };
      });

    const undated = (event: PointerEvent, task: Task, movable: boolean) =>
      press(event, () => {
        const { scroll } = latest.current;
        const spot = scroll.spot();
        const start: Point = { x: event.clientX, y: event.clientY };
        let day: number | null = null;
        const near = (at: Point) => {
          const area = areaOf();
          return contains(new DOMRect(area.left - 24, area.top, area.width + 24, area.height), at);
        };
        const draw = (at: Point) => {
          if (ghostRef.current) {
            ghostRef.current.style.transform = `translate(${at.x - GHOST_OFFSET}px, ${at.y - GHOST_OFFSET}px)`;
          }
          day = contains(areaOf(), at) ? scroll.dayAt(at.x) : null;
          mark(day === null ? null : daysOf(datesFromDay(task, dateAt(day))));
        };
        const loop = dragLoop(start, draw, near);
        const clear = () => {
          setLifted(null);
          setRange(null);
        };
        paintRef.current = () => draw(loop.at());
        return {
          lift: () => {
            const root = rootOf();
            if (!movable || !root) return false;
            root.dataset["dragging"] = "move";
            setLifted({ undated: task });
            loop.run();
            return true;
          },
          move: loop.move,
          end: () => {
            loop.stop();
            release();
          },
          cancel: () => {
            clear();
            scroll.putBack(spot);
          },
          hold: clear,
          drop: () => {
            draw(loop.at());
            clear();
            if (day !== null) latest.current.drop(task, datesFromDay(task, dateAt(day)));
          },
        };
      });

    return { bar, undated };
  });

  return { lifted, range, placed, ghostRef, begin, takeSwallowedClick, isPressing };
}
