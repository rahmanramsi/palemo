import { useEffect, useRef, useState, type RefObject } from "react";

const HOLD_MS = 280;
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 8;

export type Point = { x: number; y: number };
export type PressSteps = {
  lift: () => boolean;
  move: (at: Point) => void;
  end: () => void;
  drop: () => void;
  cancel: () => void;
  hold: () => void;
};

export const contains = (box: DOMRect, at: Point) =>
  at.x >= box.left && at.x < box.right && at.y >= box.top && at.y < box.bottom;
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useStillWhileDragging(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    const keepStill = (event: TouchEvent) => {
      if (root?.dataset["dragging"] !== undefined) event.preventDefault();
    };
    root?.addEventListener("touchmove", keepStill, { passive: false });
    return () => root?.removeEventListener("touchmove", keepStill);
  }, [rootRef]);
}

export function useBarPress() {
  const activeRef = useRef<{ stop: () => void } | null>(null);
  const swallowRef = useRef(false);
  useEffect(() => () => activeRef.current?.stop(), []);

  const [press] = useState(
    () => (event: PointerEvent, stepsFrom: (source: HTMLElement) => PressSteps | null) => {
      if (!event.isPrimary) return;
      swallowRef.current = false;
      const source = event.target;
      if (event.button !== 0 || event.ctrlKey || !(source instanceof HTMLElement)) return;
      activeRef.current?.stop();
      const steps = stepsFrom(source);
      if (!steps) return;
      const start: Point = { x: event.clientX, y: event.clientY };
      const touch = event.pointerType !== "mouse";
      let live = false;
      let pressed = false;
      let moved = false;

      const lift = () => {
        pressed = true;
        live = steps.lift();
      };
      const move = (at: Point) => {
        if (live) steps.move(at);
        const slop = touch ? TOUCH_SLOP : MOUSE_SLOP;
        if (Math.hypot(at.x - start.x, at.y - start.y) > slop) moved = true;
        if (live || !moved) return;
        if (touch) return stop();
        if (pressed) return;
        swallowRef.current = true;
        lift();
        if (live) steps.move(at);
      };
      const letGo = () => {
        window.clearTimeout(hold);
        steps.end();
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("blur", stop);
        source.removeEventListener("touchmove", onTouchMove);
        source.removeEventListener("touchcancel", stop);
        activeRef.current = null;
      };
      const stop = () => {
        letGo();
        if (live) steps.cancel();
      };
      const release = () => {
        letGo();
        if (touch && pressed) swallowRef.current = true;
        if (pressed && !moved) return steps.hold();
        if (live) steps.drop();
      };
      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId === event.pointerId) move({ x: ev.clientX, y: ev.clientY });
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId === event.pointerId) release();
      };
      const onTouchMove = (ev: TouchEvent) => {
        if (live) ev.preventDefault();
        const finger = ev.touches[0];
        if (finger) move({ x: finger.clientX, y: finger.clientY });
      };
      const onTouchEnd = (ev: TouchEvent) => {
        if (pressed) ev.preventDefault();
        if (activeRef.current === own) release();
      };
      const onKey = (ev: KeyboardEvent) => {
        if (!live) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.key === "Escape") stop();
      };
      const own = { stop };
      const hold = touch ? window.setTimeout(lift, HOLD_MS) : 0;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", stop);
      window.addEventListener("keydown", onKey, true);
      window.addEventListener("blur", stop);
      if (touch) {
        source.addEventListener("touchmove", onTouchMove, { passive: false });
        source.addEventListener("touchend", onTouchEnd, { once: true, passive: false });
        source.addEventListener("touchcancel", stop);
      }
      activeRef.current = own;
    },
  );

  const [takeSwallowedClick] = useState(() => (clicks: number) => {
    const swallowed = swallowRef.current && clicks > 0;
    swallowRef.current = false;
    return swallowed;
  });
  const [isPressing] = useState(() => () => activeRef.current !== null);

  return { press, takeSwallowedClick, isPressing };
}
