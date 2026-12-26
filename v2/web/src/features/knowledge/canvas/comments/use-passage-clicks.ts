import { useEffect, useRef, type RefObject } from "react";

import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import { pageCommands } from "@/features/knowledge/canvas/page/editor-commands";

const CLICK_TRAVEL_PX = 4;

export function usePassageClicks({
  container,
  editor,
  enabled,
  onPassage,
}: {
  container: RefObject<HTMLElement | null>;
  editor: () => CanvasEditorInstance | null;
  enabled: boolean;
  onPassage: (groupIds: readonly string[]) => void;
}) {
  const current = useRef({ editor, onPassage });
  useEffect(() => {
    current.current = { editor, onPassage };
  });
  useEffect(() => {
    const element = container.current;
    if (!element || !enabled) return;
    let pressed: { x: number; y: number } | null = null;
    const onPress = ({ button, clientX, clientY }: MouseEvent) => {
      pressed = button === 0 ? { x: clientX, y: clientY } : null;
    };
    const onClick = (event: MouseEvent) => {
      const from = pressed;
      pressed = null;
      const open = current.current.editor();
      if (!from || !open || !(event.target instanceof HTMLCanvasElement)) return;
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > CLICK_TRAVEL_PX) return;
      const under = pageCommands(open).getPositionContextByEvent(event)?.element;
      if (under?.groupIds?.length && !under.url) current.current.onPassage(under.groupIds);
    };
    element.addEventListener("mousedown", onPress);
    element.addEventListener("click", onClick);
    return () => {
      element.removeEventListener("mousedown", onPress);
      element.removeEventListener("click", onClick);
    };
  }, [container, enabled]);
}
