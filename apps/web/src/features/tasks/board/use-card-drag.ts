import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { edgeScroll } from "@/features/tasks/board/board-fill";

const mouseThresholdPx = 5;
const touchHoldMs = 280;
const touchSlopPx = 8;
const outsideBoardPx = 24;

export type DropSpot = { lane: string; index: number };
export type CardDrag = { id: string; from: DropSpot; width: number; height: number };
export type CardDrop = CardDrag & { to: DropSpot; ids: string[] };

type Point = { x: number; y: number };

const columnsOf = (board: HTMLElement) => [
  ...board.querySelectorAll<HTMLElement>("[data-board-column]"),
];
const cardsOf = (column: HTMLElement) => [
  ...column.querySelectorAll<HTMLElement>("[data-board-card]"),
];
const otherCards = (column: HTMLElement, id: string) =>
  cardsOf(column).filter((card) => card.dataset["boardCard"] !== id);
const viewportOf = (column: HTMLElement) =>
  column.querySelector<HTMLElement>("[data-slot=scroll-area-viewport]");

function spotAt(board: HTMLElement, id: string, at: Point): DropSpot | null {
  const frame = board.getBoundingClientRect();
  if (at.y < frame.top - outsideBoardPx || at.y > frame.bottom + outsideBoardPx) return null;
  edgeScroll(board, "x", at.x);
  const column = columnsOf(board).find((element) => {
    const box = element.getBoundingClientRect();
    return at.x >= box.left && at.x <= box.right;
  });
  const lane = column?.dataset["boardColumn"];
  if (!column || !lane) return null;
  const viewport = viewportOf(column);
  if (viewport) edgeScroll(viewport, "y", at.y);
  const index = otherCards(column, id).filter((card) => {
    const box = card.getBoundingClientRect();
    return at.y > box.top + box.height / 2;
  }).length;
  return { lane, index };
}

export function useCardDrag(
  boardRef: RefObject<HTMLElement | null>,
  shown: boolean,
  onDrop: (drop: CardDrop) => void,
) {
  const ghostRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const swallowClick = useRef(false);
  const [drag, setDrag] = useState<CardDrag | null>(null);
  const [spot, setSpot] = useState<DropSpot | null>(null);
  const latestDrop = useRef(onDrop);
  useLayoutEffect(() => {
    latestDrop.current = onDrop;
  });

  useEffect(() => {
    const board = boardRef.current;
    const keepPageStill = (event: TouchEvent) => {
      if (boardRef.current?.dataset["dragging"] !== undefined) event.preventDefault();
    };
    board?.addEventListener("touchmove", keepPageStill, { passive: false });
    return () => {
      board?.removeEventListener("touchmove", keepPageStill);
      stopRef.current?.();
    };
  }, [boardRef, shown]);

  const [begin] = useState(() => (event: PointerEvent, card: HTMLElement) => {
    swallowClick.current = false;
    const id = card.dataset["boardCard"];
    const column = card.closest<HTMLElement>("[data-board-column]");
    const lane = column?.dataset["boardColumn"];
    if (event.button !== 0 || !event.isPrimary || !id || !column || !lane) return;
    stopRef.current?.();
    const box = card.getBoundingClientRect();
    const start: Point = { x: event.clientX, y: event.clientY };
    const touch = event.pointerType !== "mouse";
    const from: DropSpot = { lane, index: cardsOf(column).indexOf(card) };
    const grabbed: CardDrag = { id, from, width: box.width, height: box.height };
    let at = start;
    let target: DropSpot | null = from;
    let live = false;
    let frame = 0;

    const paint = () => {
      const board = boardRef.current;
      if (!board) return stop();
      if (ghostRef.current) {
        const x = box.left + at.x - start.x;
        const y = box.top + at.y - start.y;
        ghostRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(1.5deg)`;
        ghostRef.current.style.visibility = "visible";
      }
      const next = spotAt(board, id, at);
      if (next?.lane !== target?.lane || next?.index !== target?.index) {
        target = next;
        setSpot(next);
      }
      frame = requestAnimationFrame(paint);
    };
    const forgetSwallowedClick = () => {
      swallowClick.current = false;
    };
    const lift = () => {
      const board = boardRef.current;
      if (!board) return;
      live = true;
      swallowClick.current = true;
      window.addEventListener("pointerdown", forgetSwallowedClick, { capture: true, once: true });
      board.dataset["dragging"] = "";
      setDrag(grabbed);
      setSpot(from);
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
      if (boardRef.current) delete boardRef.current.dataset["dragging"];
      stopRef.current = null;
    };
    const settle = () => {
      setDrag(null);
      setSpot(null);
    };
    const stop = () => {
      letGo();
      settle();
    };
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== event.pointerId) return;
      at = { x: moved.clientX, y: moved.clientY };
      if (live) return;
      const distance = Math.hypot(at.x - start.x, at.y - start.y);
      if (touch && distance > touchSlopPx) stop();
      else if (!touch && distance > mouseThresholdPx) lift();
    };
    const release = (released: PointerEvent) => {
      if (released.pointerId !== event.pointerId) return;
      const board = boardRef.current;
      const to = live ? target : null;
      const into =
        to && board && columnsOf(board).find((c) => c.dataset["boardColumn"] === to.lane);
      const ids = into
        ? otherCards(into, id).flatMap((other) => other.dataset["boardCard"] ?? [])
        : [];
      if (!to || !into || (to.lane === from.lane && to.index === from.index)) return stop();
      letGo();
      latestDrop.current({ ...grabbed, to, ids });
      window.setTimeout(settle, 0);
    };
    const cancelByKey = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape" || !live) return;
      pressed.preventDefault();
      pressed.stopPropagation();
      stop();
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
