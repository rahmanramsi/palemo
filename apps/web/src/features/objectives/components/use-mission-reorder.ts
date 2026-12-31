import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";

import { moveMissionToGap, type StatementDraft } from "@/features/objectives/statement-draft";

type Drag = { key: string; gap: number };

export type DropEdge = "before" | "after" | null;

export type HandleProps = {
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

const scrollZonePx = 56;
const scrollStepPx = 8;

function gapAt(list: HTMLElement, clientY: number): number {
  const rows = [...list.children];
  const below = rows.findIndex((row) => {
    const box = row.getBoundingClientRect();
    return clientY < box.top + box.height / 2;
  });
  return below === -1 ? rows.length : below;
}

function scrollStepAt(viewport: Element, clientY: number): number {
  const box = viewport.getBoundingClientRect();
  if (clientY < box.top + scrollZonePx) return -scrollStepPx;
  if (clientY > box.bottom - scrollZonePx) return scrollStepPx;
  return 0;
}

export function useMissionReorder({
  draft,
  listRef,
  onMove,
}: {
  draft: StatementDraft;
  listRef: RefObject<HTMLOListElement | null>;
  onMove: (next: StatementDraft, key: string) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const pointerY = useRef(0);
  const draggedKey = drag?.key ?? null;

  useEffect(() => {
    if (draggedKey === null) return;
    let frame = 0;
    const followPointer = () => {
      const list = listRef.current;
      const viewport = list?.closest('[data-slot="overlay-body"]');
      if (list && viewport) {
        viewport.scrollTop += scrollStepAt(viewport, pointerY.current);
        const gap = gapAt(list, pointerY.current);
        setDrag((current) => (current && current.gap !== gap ? { ...current, gap } : current));
      }
      frame = requestAnimationFrame(followPointer);
    };
    frame = requestAnimationFrame(followPointer);
    return () => cancelAnimationFrame(frame);
  }, [draggedKey, listRef]);

  const from = draft.missions.findIndex((m) => m.key === draggedKey);
  const moves = drag !== null && drag.gap !== from && drag.gap !== from + 1;

  return {
    draggedKey,
    dropEdgeOf: (index: number): DropEdge => {
      if (!moves) return null;
      if (drag.gap === index) return "before";
      return drag.gap === draft.missions.length && index === drag.gap - 1 ? "after" : null;
    },
    handleProps: (key: string): HandleProps => ({
      onPointerDown: (event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointerY.current = event.clientY;
        setDrag({ key, gap: draft.missions.findIndex((m) => m.key === key) });
      },
      onPointerMove: (event) => {
        pointerY.current = event.clientY;
      },
      onPointerUp: () => {
        const list = listRef.current;
        if (drag && list) onMove(moveMissionToGap(draft, key, gapAt(list, pointerY.current)), key);
        setDrag(null);
      },
      onPointerCancel: () => setDrag(null),
      onKeyDown: (event) => {
        if (event.key !== "Escape" || !drag) return;
        event.preventDefault();
        event.stopPropagation();
        setDrag(null);
      },
    }),
  };
}
