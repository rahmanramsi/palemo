import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { CircleCheckIcon, MessageSquareIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { useEditorHook } from "@/features/knowledge/document/editor/editor-hooks";
import {
  focusTool,
  holdSelection,
  leaveOnEscape,
  moveInToolbar,
} from "@/features/knowledge/document/editor/toolbar-state";
import { scrollParentOf } from "@/shared/editor/scroll-edge";

const GAP_PX = 8;
const EDGE_PX = 8;
const KEYS_SETTLE_MS = 150;

const HANDLES_PX = 28;

type Spot = { left: number; top: number; bottom: number };

function selectedText(editor: Editor): string {
  const { doc, selection } = editor.state;
  if (!(selection instanceof TextSelection) || selection.empty) return "";
  return doc.textBetween(selection.from, selection.to, " ", " ").replace(/\s+/g, " ").trim();
}

function spotOf(editor: Editor): Spot | null {
  if (editor.isDestroyed || selectedText(editor) === "") return null;
  const { view, state } = editor;
  const start = view.coordsAtPos(state.selection.from, 1);
  const end = view.coordsAtPos(state.selection.to, -1);
  const parent = scrollParentOf(view.dom);
  const box =
    parent instanceof Window
      ? { top: 0, bottom: parent.innerHeight }
      : parent.getBoundingClientRect();
  if (end.bottom < box.top || start.top > box.bottom) return null;
  const isOneLine = Math.abs(start.top - end.top) < 4;
  return {
    left: isOneLine ? (start.left + end.right) / 2 : start.left,
    top: Math.max(start.top, box.top),
    bottom: Math.min(end.bottom, box.bottom),
  };
}

function isSelectedOnPage(text: HTMLElement): boolean {
  const selection = document.getSelection();
  return (
    selection !== null &&
    !selection.isCollapsed &&
    (text.contains(selection.anchorNode) || text.contains(selection.focusNode))
  );
}

function followSelectionPastTheText(editor: Editor) {
  const { view, state } = editor;
  const range = document.getSelection()?.getRangeAt(0);
  if (!range) return;
  const startsInside = view.dom.contains(range.startContainer);
  const endsInside = view.dom.contains(range.endContainer);
  if (startsInside && endsInside) return;
  const from = startsInside ? view.posAtDOM(range.startContainer, range.startOffset) : 0;
  const to = endsInside
    ? view.posAtDOM(range.endContainer, range.endOffset)
    : state.doc.content.size;
  const selection = TextSelection.between(state.doc.resolve(from), state.doc.resolve(to));
  if (!selection.eq(state.selection)) view.dispatch(state.tr.setSelection(selection));
}

function useSelectionSpot(editor: Editor, bubble: React.RefObject<HTMLElement | null>) {
  const [spot, setSpot] = useState<Spot | null>(null);
  useEffect(() => {
    const { dom } = editor.view;
    let isPointerDown = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;
    const holdsFocus = () =>
      (editor.isEditable ? editor.view.hasFocus() : isSelectedOnPage(dom)) ||
      bubble.current?.contains(document.activeElement) === true;
    const place = () => {
      if (isPointerDown || editor.isDestroyed || !holdsFocus()) {
        setSpot(null);
        return;
      }
      if (!editor.isEditable && isSelectedOnPage(dom)) followSelectionPastTheText(editor);
      setSpot(spotOf(editor));
    };
    const later = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(place, ms);
    };
    const down = (event: PointerEvent) => {
      if (bubble.current?.contains(event.target as Node)) return;
      isPointerDown = true;
      setSpot(null);
    };
    const up = () => {
      if (!isPointerDown) return;
      isPointerDown = false;
      later(0);
    };
    const changed = () => {
      if (editor.state.selection.empty) {
        clearTimeout(timer);
        setSpot(null);
      } else later(KEYS_SETTLE_MS);
    };
    const scrolled = () => {
      if (editor.state.selection.empty) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    const blurred = () => later(0);
    const focused = () => later(KEYS_SETTLE_MS);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    window.addEventListener("scroll", scrolled, { capture: true, passive: true });
    window.addEventListener("resize", scrolled);
    dom.addEventListener("focusout", blurred);
    dom.addEventListener("focusin", focused);
    editor.on("selectionUpdate", changed);
    editor.on("update", changed);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      window.removeEventListener("scroll", scrolled, { capture: true });
      window.removeEventListener("resize", scrolled);
      dom.removeEventListener("focusout", blurred);
      dom.removeEventListener("focusin", focused);
      editor.off("selectionUpdate", changed);
      editor.off("update", changed);
    };
  }, [editor, bubble]);
  return [spot, () => setSpot(null)] as const;
}

export function SelectionBubble({
  editor,
  onComment,
  onCreateTask,
}: {
  editor: Editor;
  onComment?: (() => void) | undefined;
  onCreateTask?: ((text: string) => void) | undefined;
}) {
  const { t } = useLingui();
  const bubble = useRef<HTMLDivElement>(null);
  const [spot, hide] = useSelectionSpot(editor, bubble);
  const isOpen = spot !== null && (onComment !== undefined || onCreateTask !== undefined);
  useEditorHook(editor, "comment", onComment !== undefined, () => {
    if (selectedText(editor) === "") return;
    hide();
    onComment?.();
  });
  useEditorHook(editor, "focusBubble", isOpen, () => focusTool(bubble.current));

  useLayoutEffect(() => {
    const element = bubble.current;
    if (!element || !spot) return;
    const { offsetWidth: width, offsetHeight: height } = element;
    const isTouchReading = !editor.isEditable && window.matchMedia("(pointer: coarse)").matches;
    const above = isTouchReading ? -Infinity : spot.top - height - GAP_PX;
    const gap = isTouchReading ? HANDLES_PX : GAP_PX;
    const below = Math.min(spot.bottom + gap, window.innerHeight - height - EDGE_PX);
    const left = Math.min(
      Math.max(spot.left - width / 2, EDGE_PX),
      window.innerWidth - width - EDGE_PX,
    );
    element.style.top = `${above >= EDGE_PX ? above : below}px`;
    element.style.left = `${left}px`;
  }, [spot, editor]);

  if (!isOpen) return null;
  return createPortal(
    <div
      ref={bubble}
      role="toolbar"
      aria-label={t`Selected text`}
      data-document-bubble=""
      className="fixed z-40 flex items-center gap-0.5 rounded-xl bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
      onMouseDown={holdSelection}
      onKeyDownCapture={(event) => leaveOnEscape(event, () => editor.view.focus())}
      onKeyDown={moveInToolbar}
    >
      {onComment ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="pointer-coarse:h-11"
          data-tool="comment"
          onClick={() => {
            hide();
            onComment();
          }}
        >
          <MessageSquareIcon aria-hidden="true" />
          {t`Comment`}
        </Button>
      ) : null}
      {onCreateTask ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="pointer-coarse:h-11"
          data-tool="task"
          onClick={() => {
            const text = selectedText(editor);
            hide();
            if (text !== "") onCreateTask(text);
          }}
        >
          <CircleCheckIcon aria-hidden="true" />
          {t`Create task`}
        </Button>
      ) : null}
    </div>,
    document.body,
  );
}
