import { useEffect, useRef, type RefObject } from "react";

import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import { pageCommands } from "@/features/knowledge/canvas/page/editor-commands";
import { appRouteOf } from "@/features/knowledge/editor/links";

const POPUP_LINK = ".ce-hyperlink-popup a[href]";
const CLICK_TRAVEL_PX = 4;

function linkUnder(editor: CanvasEditorInstance | null, event: MouseEvent): string | null {
  if (!editor || !(event.target instanceof HTMLCanvasElement)) return null;
  const element = pageCommands(editor).getPositionContextByEvent(event)?.element;
  return element?.type === "hyperlink" && element.url ? element.url : null;
}

export function followLink(address: string, openInApp: (path: string) => void) {
  const path = appRouteOf(address);
  if (path !== null) openInApp(path);
  else if (/^(?:https?|mailto|tel):/iu.test(address)) {
    window.open(address, "_blank", "noopener,noreferrer");
  }
}

export function useDocumentLinks({
  container,
  editor,
  editing,
  openInApp,
}: {
  container: RefObject<HTMLElement | null>;
  editor: () => CanvasEditorInstance | null;
  editing: boolean;
  openInApp: (path: string) => void;
}) {
  const current = useRef({ editor, editing, openInApp });
  useEffect(() => {
    current.current = { editor, editing, openInApp };
  });
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let pressed: { address: string; x: number; y: number } | null = null;
    const onPress = (event: MouseEvent) => {
      pressed = null;
      if (event.button !== 0) return;
      const follows = !current.current.editing || event.metaKey || event.ctrlKey;
      const address = follows ? linkUnder(current.current.editor(), event) : null;
      if (address === null) return;
      pressed = { address, x: event.clientX, y: event.clientY };
      event.preventDefault();
      event.stopPropagation();
    };
    const onClick = (event: MouseEvent) => {
      const popupLink =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>(POPUP_LINK)
          : null;
      const link = pressed;
      pressed = null;
      const stayed =
        link !== null &&
        Math.hypot(event.clientX - link.x, event.clientY - link.y) <= CLICK_TRAVEL_PX;
      const address = popupLink?.href ?? (stayed ? link.address : null);
      if (address === null) return;
      event.preventDefault();
      event.stopPropagation();
      followLink(address, current.current.openInApp);
    };
    element.addEventListener("mousedown", onPress, true);
    element.addEventListener("click", onClick, true);
    return () => {
      element.removeEventListener("mousedown", onPress, true);
      element.removeEventListener("click", onClick, true);
    };
  }, [container]);
}
