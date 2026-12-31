import { pageScroller } from "@/app/shell/page-scroller";
import { edgeScrollDelta } from "@/features/tasks/board/board-model";

export function fillHeight(element: HTMLElement | null) {
  if (!element) return;
  const main = pageScroller();
  const padded = element.closest("[data-slot=page-body]") ?? main;
  const update = () => {
    const top =
      element.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
    const below = parseFloat(getComputedStyle(padded).paddingBottom) || 0;
    element.style.setProperty("--board-top", `${Math.round(top)}px`);
    element.style.setProperty("--board-below", `${Math.round(below)}px`);
  };
  update();
  const observer = new ResizeObserver(update);
  for (let node: Element | null = element; node && node !== main; node = node.parentElement) {
    for (
      let sibling = node.previousElementSibling;
      sibling;
      sibling = sibling.previousElementSibling
    )
      observer.observe(sibling);
  }
  observer.observe(padded);
  window.addEventListener("resize", update);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", update);
  };
}

export function edgeScroll(element: HTMLElement, axis: "x" | "y", position: number) {
  const box = element.getBoundingClientRect();
  if (axis === "y") element.scrollTop += edgeScrollDelta(position, box.top, box.bottom);
  else element.scrollLeft += edgeScrollDelta(position, box.left, box.right);
}
