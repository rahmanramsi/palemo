import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useLayoutEffect, useState, type KeyboardEvent, type RefObject } from "react";

import { formattingOf, type Formatting } from "@/features/knowledge/document/editor/formatting";

export type ToolProps = { "data-tool": string; tabIndex: number };
export type ToolbarRoom = "wide" | "medium" | "narrow";

const WIDE_PX = 652;
const MEDIUM_PX = 512;

export function useFormatting(editor: Editor): Formatting {
  return useEditorState({ editor, selector: ({ editor: now }) => formattingOf(now) });
}

export function useToolbarRoom(ref: RefObject<HTMLElement | null>): ToolbarRoom {
  const [room, setRoom] = useState<ToolbarRoom>("wide");
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      setRoom(width >= WIDE_PX ? "wide" : width >= MEDIUM_PX ? "medium" : "narrow");
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return room;
}

const toolsIn = (toolbar: HTMLElement) => [...toolbar.querySelectorAll<HTMLElement>("[data-tool]")];

export function focusTool(toolbar: HTMLElement | null) {
  if (!toolbar) return;
  const tools = toolsIn(toolbar);
  (tools.find((tool) => tool.tabIndex === 0) ?? tools[0])?.focus();
}

export const backTo = (editor: Editor) => () => {
  if (!editor.isDestroyed) editor.view.focus();
  return false;
};

export function leaveOnEscape(event: KeyboardEvent<HTMLElement>, onLeave: () => void) {
  if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
  if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
  event.preventDefault();
  onLeave();
}

export function moveInToolbar(event: KeyboardEvent<HTMLElement>) {
  const toolbar = event.currentTarget;
  if (!(event.target instanceof Element) || !toolbar.contains(event.target)) return;
  const tools = toolsIn(toolbar);
  const now = tools.indexOf(event.target.closest<HTMLElement>("[data-tool]") as HTMLElement);
  const next = {
    ArrowRight: (now + 1) % tools.length,
    ArrowLeft: (now - 1 + tools.length) % tools.length,
    Home: 0,
    End: tools.length - 1,
  }[event.key];
  if (next === undefined || now < 0) return;
  event.preventDefault();
  tools[next]?.focus();
}

export function holdSelection(event: {
  currentTarget: EventTarget & Element;
  target: EventTarget;
  preventDefault: () => void;
}) {
  if (event.target instanceof Node && event.currentTarget.contains(event.target)) {
    event.preventDefault();
  }
}
