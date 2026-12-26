import { edgeScrollDelta } from "@/features/tasks/board/board-model";

export function fillHeight(element: HTMLElement | null) {
  if (!element) return;
  const main = element.closest("main");
  const padded = element.closest("[data-slot=page-body]") ?? main;
  const update = () => {
    const top = element.getBoundingClientRect().top + window.scrollY;
    const below = padded ? parseFloat(getComputedStyle(padded).paddingBottom) || 0 : 0;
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
  if (padded) observer.observe(padded);
  window.addEventListener("resize", update);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", update);
  };
}

export function edgeScroll(
  element: HTMLElement,
  axis: "x" | "y",
  clientX: number,
  clientY: number,
) {
  const box = element.getBoundingClientRect();
  const delta =
    axis === "y"
      ? edgeScrollDelta(clientY, box.top, box.bottom)
      : edgeScrollDelta(clientX, box.left, box.right);
  if (delta === 0) return;
  if (axis === "y") element.scrollTop += delta;
  else element.scrollLeft += delta;
}
