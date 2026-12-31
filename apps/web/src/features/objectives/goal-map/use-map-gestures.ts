import {
  useEffect,
  useEffectEvent,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";

import { clampZoom, zoomedAt, type MapView } from "@/features/objectives/goal-map/layout";

const DRAG_START = 4;
const LINE_HEIGHT = 20;
const TOOLS = "[data-map-tools]";

type Point = { x: number; y: number };
type Grip = Point & { view: MapView; moved: boolean; spread: number };

const isTool = (target: EventTarget | null) =>
  target instanceof Element && target.closest(TOOLS) !== null;

function middleOf(points: readonly Point[]): Point & { spread: number } {
  const [a, b] = points;
  if (!a) return { x: 0, y: 0, spread: 0 };
  if (!b) return { ...a, spread: 0 };
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    spread: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

export function useMapGestures({
  stage,
  current,
  put,
}: {
  stage: RefObject<HTMLElement | null>;
  current: () => MapView | null;
  put: (view: MapView) => void;
}) {
  const touches = useRef(new Map<number, Point>());
  const grip = useRef<Grip | null>(null);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    const view = current();
    if (isTool(event.target) || !stage.current) return;
    event.preventDefault();
    if (!view) return;
    const unit =
      event.deltaMode === 1 ? LINE_HEIGHT : event.deltaMode === 2 ? stage.current.clientHeight : 1;
    const at = stage.current.getBoundingClientRect();
    if (event.ctrlKey || event.metaKey) {
      const pinching = event.ctrlKey && Math.abs(event.deltaY) < 50;
      const factor = 2 ** (-event.deltaY * unit * (pinching ? 0.01 : 0.002));
      put(zoomedAt(view, view.zoom * factor, event.clientX - at.left, event.clientY - at.top));
      return;
    }
    const sideways = event.shiftKey && event.deltaX === 0;
    const dx = sideways ? event.deltaY : event.deltaX;
    const dy = sideways ? 0 : event.deltaY;
    put({ ...view, x: view.x - dx * unit, y: view.y - dy * unit });
  });

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => onWheel(event);
    const stay = () => {
      element.scrollLeft = 0;
      element.scrollTop = 0;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("scroll", stay);
    return () => {
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("scroll", stay);
    };
  }, [stage]);

  const hold = () => {
    const view = current();
    if (!view) return;
    const moved = grip.current?.moved ?? false;
    grip.current = { ...middleOf([...touches.current.values()]), view, moved };
  };
  const release = (event: PointerEvent) => {
    touches.current.delete(event.pointerId);
    if (touches.current.size > 0) hold();
  };

  return {
    onPointerDown: (event: PointerEvent) => {
      if (event.button !== 0 || isTool(event.target)) return;
      if (event.isPrimary) touches.current.clear();
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (touches.current.size === 1) grip.current = null;
      hold();
    },
    onPointerMove: (event: PointerEvent) => {
      const from = grip.current;
      const element = stage.current;
      if (!from || !element || !touches.current.has(event.pointerId)) return;
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const to = middleOf([...touches.current.values()]);
      const still = from.spread === 0 && Math.hypot(to.x - from.x, to.y - from.y) < DRAG_START;
      if (!from.moved && still) return;
      from.moved = true;
      for (const id of touches.current.keys())
        if (!element.hasPointerCapture(id)) element.setPointerCapture(id);
      const at = element.getBoundingClientRect();
      const { view } = from;
      const zoom =
        from.spread > 0 && to.spread > 0
          ? clampZoom((view.zoom * to.spread) / from.spread)
          : view.zoom;
      const x = (from.x - at.left - view.x) / view.zoom;
      const y = (from.y - at.top - view.y) / view.zoom;
      put({ zoom, x: to.x - at.left - x * zoom, y: to.y - at.top - y * zoom });
    },
    onPointerUp: release,
    onPointerCancel: release,
    onClickCapture: (event: MouseEvent) => {
      const dragged = grip.current?.moved === true && !isTool(event.target);
      grip.current = null;
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
