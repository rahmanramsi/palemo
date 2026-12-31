import { useEffect, useEffectEvent, type RefObject } from "react";

const ROW_LINK = "[data-row-link]";
const TYPING = "input, textarea, select, [contenteditable=true]";
const LAYERS = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox]";
const HANDLES_ARROWS = "[role=tab], [role=combobox]";

const steps: Readonly<Record<string, { delta: 1 | -1; anywhere: boolean }>> = {
  j: { delta: 1, anywhere: true },
  k: { delta: -1, anywhere: true },
  ArrowDown: { delta: 1, anywhere: false },
  ArrowUp: { delta: -1, anywhere: false },
};

export function useRowKeys({
  rootRef,
  selectedKey,
  openRow,
}: {
  rootRef: RefObject<HTMLElement | null>;
  selectedKey: string | null;
  openRow: (key: string) => void;
}): void {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const step = steps[event.key];
    const target = event.target instanceof Element ? event.target : null;
    if (!step || !target || event.defaultPrevented || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (target.closest(TYPING) || document.querySelector(LAYERS)) return;
    const onRow = target.closest<HTMLElement>(ROW_LINK);
    if (!onRow && (!step.anywhere || target.closest(HANDLES_ARROWS))) return;
    const links = [...(rootRef.current?.querySelectorAll<HTMLElement>(ROW_LINK) ?? [])];
    const from = onRow ?? links.find((link) => link.dataset["rowLink"] === selectedKey);
    const next = from ? links[links.indexOf(from) + step.delta] : links.at(step.delta > 0 ? 0 : -1);
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    next.closest("li")?.scrollIntoView({ block: "nearest" });
    const key = next.dataset["rowLink"];
    if (selectedKey !== null && key) openRow(key);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);
}
