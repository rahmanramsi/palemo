export const stickyBarSelector = "[data-detail-bar], [data-sticky-footer]";

const gapAboveBarPx = 12;

type BarRect = Pick<DOMRect, "top" | "bottom" | "height">;

export function toastBarClearance(bars: readonly BarRect[], viewportHeight: number): number {
  let clearance = 0;
  for (const bar of bars) {
    if (bar.height <= 0 || bar.top >= viewportHeight || bar.bottom <= 0) continue;
    clearance = Math.max(clearance, Math.ceil(viewportHeight - bar.top) + gapAboveBarPx);
  }
  return clearance;
}

export const overlayBarSelector =
  "[data-slot=overlay-footer], [data-slot=alert-dialog-footer], [data-slot=drawer-footer]";

type OverlayBarRect = BarRect & Pick<DOMRect, "left" | "right">;

export function overlayBarClearance(
  bars: readonly OverlayBarRect[],
  toast: { left: number; right: number; height: number; clearance: number },
  viewportHeight: number,
): number {
  let clearance = toast.clearance;
  for (const bar of [...bars].sort((a, b) => b.bottom - a.bottom)) {
    if (bar.height <= 0 || bar.right <= toast.left || bar.left >= toast.right) continue;
    const toastBottom = viewportHeight - clearance;
    if (bar.top >= toastBottom || bar.bottom <= toastBottom - toast.height) continue;
    clearance = Math.ceil(viewportHeight - bar.top) + gapAboveBarPx;
  }
  return clearance;
}
