import { useLayoutEffect, useRef, type RefObject } from "react";

const EASE_OUT = "cubic-bezier(0.215, 0.61, 0.355, 1)";
const DURATION_MS = 180;

function currentShift(item: HTMLElement): number {
  const transform = getComputedStyle(item).transform;
  if (!transform || transform === "none") return 0;
  return new DOMMatrixReadOnly(transform).m42;
}

export function useFlip(container: RefObject<HTMLElement | null>, layoutKey: string) {
  const previous = useRef(new Map<Element, number>());
  useLayoutEffect(() => {
    const list = container.current;
    if (!list) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<Element, number>();
    for (const child of Array.from(list.children)) {
      if (!(child instanceof HTMLElement) || child.dataset["boardStill"] !== undefined) continue;
      const top = child.offsetTop;
      next.set(child, top);
      const before = previous.current.get(child);
      if (still || before === undefined || before === top) continue;
      const from = before + currentShift(child) - top;
      for (const running of child.getAnimations()) running.cancel();
      if (from === 0) continue;
      child.animate([{ transform: `translateY(${from}px)` }, { transform: "translateY(0)" }], {
        duration: DURATION_MS,
        easing: EASE_OUT,
      });
    }
    previous.current = next;
  }, [container, layoutKey]);
}
