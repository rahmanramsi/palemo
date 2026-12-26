import { useEffect, useEffectEvent, type RefObject } from "react";

type Point = { x: number; y: number };

function spread(touches: TouchList): { distance: number; middle: Point } | null {
  const [a, b] = [touches[0], touches[1]];
  if (!a || !b) return null;
  return {
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    middle: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
  };
}

export function usePinchZoom(
  container: RefObject<HTMLElement | null>,
  onPinch: (ratio: number, middle: Point) => void,
) {
  const finished = useEffectEvent(onPinch);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let start: ReturnType<typeof spread> = null;
    let ratio = 1;
    const pages = () => element.querySelector<HTMLElement>('[data-slot="canvas-document"]');
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      start = spread(event.touches);
      ratio = 1;
      const target = pages();
      if (!start || !target) return;
      const box = target.getBoundingClientRect();
      target.style.transformOrigin = `${start.middle.x - box.left}px ${start.middle.y - box.top}px`;
      event.preventDefault();
    };
    const onMove = (event: TouchEvent) => {
      const now = start && spread(event.touches);
      if (!start || !now) return;
      event.preventDefault();
      ratio = now.distance / Math.max(1, start.distance);
      const target = pages();
      if (target) target.style.transform = `scale(${ratio})`;
    };
    const onEnd = () => {
      if (!start) return;
      const { middle } = start;
      start = null;
      const target = pages();
      if (target) {
        target.style.transform = "";
        target.style.transformOrigin = "";
      }
      finished(ratio, middle);
    };
    element.addEventListener("touchstart", onStart, { passive: false });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd);
    element.addEventListener("touchcancel", onEnd);
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", onEnd);
    };
  }, [container]);
}
