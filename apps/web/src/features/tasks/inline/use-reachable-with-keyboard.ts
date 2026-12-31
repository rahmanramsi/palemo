import { useEffect, type RefObject } from "react";

import { pageScroller } from "@/app/shell/page-scroller";

const gapPx = 12;

export function hiddenBelow(bottom: number, visibleBottom: number): number {
  return Math.max(0, Math.ceil(bottom - visibleBottom + gapPx));
}

function scroller(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent === document.body ? null : parent;
    }
  }
  return null;
}

const topClearancePx = 60;

function caretRect(element: HTMLElement): DOMRect | null {
  const selection = window.getSelection();
  const node = selection?.focusNode;
  if (!selection || !node || !element.contains(node) || selection.rangeCount === 0) return null;
  const editable = (node instanceof Element ? node : node.parentElement)?.closest(
    "[contenteditable='true']",
  );
  if (!editable) return null;
  const range = document.createRange();
  range.setStart(node, selection.focusOffset);
  const caret = range.getClientRects()[0];
  if (caret) return caret;
  const line = node instanceof Element ? (node.childNodes[selection.focusOffset] ?? node) : node;
  return (line instanceof Element ? line : line.parentElement)?.getBoundingClientRect() ?? null;
}

export function useReachableWithKeyboard(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current;
    const viewport = window.visualViewport;
    if (!element || !viewport) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        element.style.setProperty("--visible-height", `${Math.round(viewport.height)}px`);
        if (!element.contains(document.activeElement)) return;
        const bars = [...document.querySelectorAll<HTMLElement>("[data-detail-bar]")].map((bar) =>
          bar.getBoundingClientRect(),
        );
        const visibleBottom = viewport.offsetTop + viewport.height;
        const barTop = bars.find((bar) => bar.height > 0 && bar.top < visibleBottom)?.top;
        const limit = barTop ?? visibleBottom;
        const target = caretRect(element) ?? element.getBoundingClientRect();
        const by = Math.min(
          hiddenBelow(target.bottom, limit),
          target.top - viewport.offsetTop - topClearancePx,
        );
        if (by > 0) (scroller(element) ?? pageScroller()).scrollBy({ top: by });
      });
    };
    update();
    viewport.addEventListener("resize", update);
    element.addEventListener("input", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      element.removeEventListener("input", update);
    };
  }, [ref]);
}
