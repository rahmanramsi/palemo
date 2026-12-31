import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

import {
  blockElements,
  blockIndexAt,
  boxIn,
  dropIndexAt,
  isBlankUnit,
  unitAt,
  type Box,
} from "@/features/knowledge/document/editor/block-geometry";
import { moveUnit } from "@/shared/editor/blocks";
import { scrollNearEdge } from "@/shared/editor/scroll-edge";

const DRAG_STARTS_PX = 4;
const REACH_LEFT_PX = 72;
const REACH_RIGHT_PX = 48;
const LINE_ABOVE_PX = 6;
const LINE_BELOW_PX = 4;

type Hovered = { node: Node; top: number };
type Dragging = { block: Box; line: number | null };

function indexOfNode(doc: Node, node: Node): number | null {
  for (let i = 0; i < doc.childCount; i++) if (doc.child(i) === node) return i;
  return null;
}

function lineAt(root: HTMLElement, blocks: readonly Element[], from: number, to: number) {
  if (to === from || to === from + 1) return null;
  const at = blocks[to];
  if (at) return boxIn(root, at).top - LINE_ABOVE_PX;
  const last = blocks.at(-1);
  if (!last) return null;
  const { top, height } = boxIn(root, last);
  return top + height + LINE_BELOW_PX;
}

function gripTop(root: HTMLElement, block: Element): number {
  const { top } = boxIn(root, block);
  if (!/^(?:P|H[1-6])$/.test(block.tagName)) return top;
  return top + (Number.parseFloat(getComputedStyle(block).lineHeight) - 26) / 2;
}

export function useBlockDrag(editor: Editor, rootRef: RefObject<HTMLDivElement | null>) {
  const [hovered, setHovered] = useState<Hovered | null>(null);
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const isDragging = useRef(false);

  useEffect(() => {
    let frame = 0;
    let point: PointerEvent | null = null;
    const place = () => {
      frame = 0;
      const root = rootRef.current;
      if (!root || !point || editor.isDestroyed || isDragging.current) return;
      const bounds = root.getBoundingClientRect();
      const isNear =
        point.clientX > bounds.left - REACH_LEFT_PX &&
        point.clientX < bounds.right + REACH_RIGHT_PX;
      const blocks = isNear ? blockElements(editor.view) : [];
      const index = blockIndexAt(blocks, point.clientY);
      const unit = index === null ? null : unitAt(editor.view, index);
      const block = index === null ? undefined : blocks[index];
      if (!unit || !block || isBlankUnit(unit)) return setHovered(null);
      const next = { node: unit.node, top: gripTop(root, block) };
      setHovered((now) => (now?.node === next.node && now.top === next.top ? now : next));
    };
    const moved = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.buttons > 0) return;
      point = event;
      frame ||= requestAnimationFrame(place);
    };
    const changed = () => {
      if (point) frame ||= requestAnimationFrame(place);
    };
    document.addEventListener("pointermove", moved, { passive: true });
    editor.on("update", changed);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", moved);
      editor.off("update", changed);
    };
  }, [editor, rootRef]);

  const start = (event: ReactPointerEvent<HTMLElement>) => {
    const root = rootRef.current;
    if (!hovered || !root || event.button !== 0) return;
    event.preventDefault();
    const { node } = hovered;
    const grip = event.currentTarget;
    const startY = event.clientY;
    let y = startY;
    let frame = 0;
    let to: number | null = null;
    grip.setPointerCapture(event.pointerId);
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const from = indexOfNode(editor.state.doc, node);
      if (from === null) return finish(false);
      scrollNearEdge(root, y);
      const blocks = blockElements(editor.view);
      const lifted = blocks[from];
      if (!lifted) return;
      to = dropIndexAt(blocks, y);
      const line = lineAt(root, blocks, from, to);
      const block = boxIn(root, lifted);
      setDragging((now) =>
        now?.line === line && now.block.top === block.top && now.block.height === block.height
          ? now
          : { block, line },
      );
    };
    const moved = (move: PointerEvent) => {
      y = move.clientY;
      if (isDragging.current || Math.abs(y - startY) < DRAG_STARTS_PX) return;
      isDragging.current = true;
      follow();
    };
    const pressed = (key: KeyboardEvent) => {
      if (key.key !== "Escape") return;
      key.preventDefault();
      key.stopPropagation();
      finish(false);
    };
    const dropped = () => finish(true);
    const cancelled = () => finish(false);
    function finish(isDropped: boolean) {
      cancelAnimationFrame(frame);
      grip.removeEventListener("pointermove", moved);
      grip.removeEventListener("pointerup", dropped);
      grip.removeEventListener("pointercancel", cancelled);
      window.removeEventListener("keydown", pressed, true);
      const wasDragging = isDragging.current;
      isDragging.current = false;
      setDragging(null);
      if (!isDropped || !wasDragging || to === null || editor.isDestroyed) return;
      const from = indexOfNode(editor.state.doc, node);
      const unit = from === null ? null : unitAt(editor.view, from);
      const tr = unit && moveUnit(editor.state, unit, to);
      setHovered(null);
      if (tr) editor.view.dispatch(tr);
      editor.view.focus();
    }
    grip.addEventListener("pointermove", moved);
    grip.addEventListener("pointerup", dropped);
    grip.addEventListener("pointercancel", cancelled);
    window.addEventListener("keydown", pressed, true);
  };

  return { hovered, dragging, start };
}
