import type { KeyArea } from "@/shared/list-reader/model";
import type { FocusTarget } from "@/shared/list-reader/types";

const typingSelector =
  "input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], [role=combobox]";
const overlaySelector =
  "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [aria-haspopup][aria-expanded=true]";

export const rowSelector = "[data-list-key]";

export function findRow(root: Element | null, key: string): HTMLElement | null {
  return root?.querySelector<HTMLElement>(`[data-list-key="${CSS.escape(key)}"]`) ?? null;
}

export function findReaderFocus(root: Element | null): HTMLElement | null {
  const reader = root?.querySelector<HTMLElement>("[data-list-reader-pane]") ?? null;
  return reader?.querySelector<HTMLElement>("[data-reader-title]") ?? reader;
}

export function findFocusTarget(
  root: Element | null,
  target: FocusTarget,
  key: string,
): HTMLElement | null {
  if (target === "row") return findRow(root, key);
  if (target === "reader") return findReaderFocus(root);
  return root?.querySelector<HTMLElement>(`[data-reader-step="${target}"]`) ?? null;
}

export function rowKeyOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>(rowSelector)?.dataset["listKey"] ?? null;
}

export function keyAreaOf(target: EventTarget | null, root: Element): KeyArea | null {
  if (!(target instanceof Element)) return null;
  if (target === document.body || target.id === "main") return "page";
  if (target.closest(overlaySelector) || target.closest(typingSelector)) return null;
  if (!root.contains(target)) return "other";
  if (target.closest("[data-list-scroll]")) return "list";
  return target.closest("[data-list-reader-pane]") ? "reader" : "other";
}
