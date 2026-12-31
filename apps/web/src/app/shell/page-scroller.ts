export const PAGE_SCROLLER_ID = "main";

export function pageScroller(): Element {
  return (
    document.getElementById(PAGE_SCROLLER_ID) ??
    document.scrollingElement ??
    document.documentElement
  );
}
