import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";
import { pageScroller } from "@/app/shell/page-scroller";
import { edgeScroll } from "@/features/tasks/board/board-fill";

const mouseThresholdPx = 5;
const touchHoldMs = 280;
const touchSlopPx = 8;
const outsideListPx = 24;

export type RowSpot = { group: MyTaskGroupName; index: number | null };
export type RowDrag = { id: string; width: number };

type Point = { x: number; y: number };
type Handlers = { drop: (id: string, to: RowSpot) => void; held: (id: string) => void };

function spotAt(list: HTMLElement, id: string, at: Point): RowSpot | null {
  const sides = list.getBoundingClientRect();
  const page = pageScroller().getBoundingClientRect();
  if (at.x < sides.left - outsideListPx || at.x > sides.right + outsideListPx) return null;
  if (at.y < page.top - outsideListPx || at.y > page.bottom + outsideListPx) return null;
  const sections = [...list.querySelectorAll<HTMLElement>("[data-mine-group]")];
  const section =
    sections.find((element) => at.y < element.getBoundingClientRect().bottom) ?? sections.at(-1);
  if (!section) return null;
  const group = section.dataset["mineGroup"] as MyTaskGroupName;
  if (section.dataset["folded"] !== undefined) return { group, index: null };
  const index = [...section.querySelectorAll<HTMLElement>("[data-task-row]")].filter((row) => {
    if (row.dataset["taskRow"] === id) return false;
    const box = row.getBoundingClientRect();
    return at.y > box.top + box.height / 2;
  }).length;
  return { group, index };
}

export function useRowDrag(listRef: RefObject<HTMLElement | null>, handlers: Handlers) {
  const ghostRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const swallowClick = useRef(false);
  const [drag, setDrag] = useState<RowDrag | null>(null);
  const [spot, setSpot] = useState<RowSpot | null>(null);
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const list = listRef.current;
    const keepPageStill = (event: TouchEvent) => {
      if (list?.dataset["dragging"] !== undefined) event.preventDefault();
    };
    const skipEmulatedClick = (event: TouchEvent) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.preventDefault();
    };
    list?.addEventListener("touchmove", keepPageStill, { passive: false });
    list?.addEventListener("touchend", skipEmulatedClick, { passive: false });
    return () => {
      list?.removeEventListener("touchmove", keepPageStill);
      list?.removeEventListener("touchend", skipEmulatedClick);
      stopRef.current?.();
    };
  }, [listRef]);

  const [begin] = useState(() => (event: PointerEvent, row: HTMLElement) => {
    swallowClick.current = false;
    const id = row.dataset["taskRow"];
    if (event.button !== 0 || event.ctrlKey || !event.isPrimary || !id) return;
    stopRef.current?.();
    const box = row.getBoundingClientRect();
    const start: Point = { x: event.clientX, y: event.clientY };
    const touch = event.pointerType !== "mouse";
    const width = Math.min(box.width, 320);
    const grip = Math.min(start.x - box.left, width / 2);
    const top = pageScroller().scrollTop;
    let at = start;
    let target: RowSpot | null = null;
    let live = false;
    let moved = false;
    let frame = 0;

    const paint = () => {
      const list = listRef.current;
      if (!list) return stop();
      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate3d(${at.x - grip}px, ${at.y - 20}px, 0)`;
        ghostRef.current.style.visibility = "visible";
      }
      if (moved) {
        edgeScroll(pageScroller() as HTMLElement, "y", at.y);
        const next = spotAt(list, id, at);
        if (next?.group !== target?.group || next?.index !== target?.index) {
          target = next;
          setSpot(next);
        }
      }
      frame = requestAnimationFrame(paint);
    };
    const forgetSwallowedClick = () => {
      swallowClick.current = false;
    };
    const lift = () => {
      const list = listRef.current;
      if (!list) return;
      live = true;
      swallowClick.current = true;
      window.addEventListener("pointerdown", forgetSwallowedClick, { capture: true, once: true });
      list.dataset["dragging"] = "";
      setDrag({ id, width });
      frame = requestAnimationFrame(paint);
    };
    const letGo = () => {
      window.clearTimeout(hold);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
      window.removeEventListener("keydown", cancelByKey, true);
      if (listRef.current) delete listRef.current.dataset["dragging"];
      stopRef.current = null;
      setDrag(null);
      setSpot(null);
    };
    const stop = () => letGo();
    const move = (event_: PointerEvent) => {
      if (event_.pointerId !== event.pointerId) return;
      at = { x: event_.clientX, y: event_.clientY };
      const distance = Math.hypot(at.x - start.x, at.y - start.y);
      if (distance > (touch ? touchSlopPx : mouseThresholdPx)) moved = true;
      if (live || !moved) return;
      if (touch) stop();
      else lift();
    };
    const release = (released: PointerEvent) => {
      if (released.pointerId !== event.pointerId) return;
      const to = live && moved ? target : null;
      const held = live && !moved;
      letGo();
      if (to) latest.current.drop(id, to);
      if (held) latest.current.held(id);
    };
    const cancelByKey = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape" || !live) return;
      pressed.preventDefault();
      pressed.stopPropagation();
      stop();
      pageScroller().scrollTop = top;
    };
    const hold = touch ? window.setTimeout(lift, touchHoldMs) : 0;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
    window.addEventListener("keydown", cancelByKey, true);
    stopRef.current = stop;
  });

  const [takeSwallowedClick] = useState(() => () => {
    const swallowed = swallowClick.current;
    swallowClick.current = false;
    return swallowed;
  });

  return { drag, spot, ghostRef, begin, takeSwallowedClick };
}
