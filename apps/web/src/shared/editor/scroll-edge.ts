const scrollEdgePx = 56;
const scrollStepPx = 12;

export function scrollParentOf(element: HTMLElement): HTMLElement | Window {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return window;
}

export function scrollNearEdge(element: HTMLElement, y: number) {
  const parent = scrollParentOf(element);
  const bounds =
    parent instanceof Window
      ? { top: 0, bottom: parent.innerHeight }
      : parent.getBoundingClientRect();
  if (y < bounds.top + scrollEdgePx) parent.scrollBy({ top: -scrollStepPx });
  else if (y > bounds.bottom - scrollEdgePx) parent.scrollBy({ top: scrollStepPx });
}
