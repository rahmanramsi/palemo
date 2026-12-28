import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import { pageCommands } from "@/features/knowledge/canvas/page/editor-commands";

const LONG_PRESS_MS = 450;
const MOVED_PX = 10;

type Point = { x: number; y: number };

function pageAt({ x, y }: Point): HTMLCanvasElement | null {
  const element = document.elementFromPoint(x, y);
  return element instanceof HTMLCanvasElement ? element : null;
}

function send(type: string, point: Point) {
  pageAt(point)?.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: point.x,
      clientY: point.y,
    }),
  );
}

export function selectByTouch(
  scroller: HTMLElement,
  editor: CanvasEditorInstance,
  { onPress, onSelect }: { onPress: () => void; onSelect: () => void },
): () => void {
  let start: Point | null = null;
  let held = false;
  let dragging = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const isPicture = (point: Point) => {
    const page = pageAt(point);
    if (!page) return true;
    const event = new MouseEvent("mousemove", { clientX: point.x, clientY: point.y });
    const { left, top } = page.getBoundingClientRect();
    Object.defineProperties(event, {
      target: { value: page },
      offsetX: { value: point.x - left },
      offsetY: { value: point.y - top },
    });
    return pageCommands(editor).getPositionContextByEvent(event)?.element?.type === "image";
  };
  const stop = () => {
    clearTimeout(timer);
    start = null;
    held = false;
    dragging = false;
  };
  const press = (event: PointerEvent) => {
    if (event.target instanceof HTMLCanvasElement) onPress();
  };
  const touchStart = (event: TouchEvent) => {
    stop();
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    if (!touch || !(event.target instanceof HTMLCanvasElement)) return;
    const point = { x: touch.clientX, y: touch.clientY };
    start = point;
    timer = setTimeout(() => {
      if (isPicture(point)) return;
      held = true;
      onSelect();
      send("dblclick", point);
    }, LONG_PRESS_MS);
  };
  const touchMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!start || !touch) return;
    const point = { x: touch.clientX, y: touch.clientY };
    const moved = Math.hypot(point.x - start.x, point.y - start.y) > MOVED_PX;
    if (!held) {
      if (moved) stop();
      return;
    }
    event.preventDefault();
    if (!dragging && !moved) return;
    if (!dragging) {
      dragging = true;
      const { startIndex } = editor.command.getRange();
      pageCommands(editor).executeReplaceRange({ startIndex, endIndex: startIndex });
      send("mousedown", start);
    }
    send("mousemove", point);
  };
  const touchEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    if (held) event.preventDefault();
    if (dragging && touch) send("mouseup", { x: touch.clientX, y: touch.clientY });
    stop();
  };
  const touchCancel = () => {
    if (dragging) document.dispatchEvent(new MouseEvent("mouseup"));
    stop();
  };
  const menu = (event: Event) => {
    if (!event.isTrusted || !start) return;
    event.preventDefault();
    event.stopPropagation();
  };

  scroller.addEventListener("pointerdown", press, true);
  scroller.addEventListener("touchstart", touchStart, { passive: true });
  scroller.addEventListener("touchmove", touchMove, { passive: false });
  scroller.addEventListener("touchend", touchEnd);
  scroller.addEventListener("touchcancel", touchCancel);
  scroller.addEventListener("contextmenu", menu, true);
  return () => {
    stop();
    scroller.removeEventListener("pointerdown", press, true);
    scroller.removeEventListener("touchstart", touchStart);
    scroller.removeEventListener("touchmove", touchMove);
    scroller.removeEventListener("touchend", touchEnd);
    scroller.removeEventListener("touchcancel", touchCancel);
    scroller.removeEventListener("contextmenu", menu, true);
  };
}
