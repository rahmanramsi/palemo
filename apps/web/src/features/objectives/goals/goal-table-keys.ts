import { useEffect, useEffectEvent, type KeyboardEvent, type RefObject } from "react";

import { isBranch, type GoalLine, type GoalNode } from "@/features/objectives/goals/goal-tree";

const HEAD_ROOM = 48;
const FOOT_ROOM = 8;

const titlesIn = (root: Element) => [...root.querySelectorAll<HTMLElement>("[data-goal-title]")];

export const titleOf = (root: Element | null, key: string) =>
  root?.querySelector<HTMLElement>(`[data-goal-title="${CSS.escape(key)}"]`) ?? null;

export function bringIntoView(title: HTMLElement | null | undefined) {
  const scroller = title?.closest("[data-scroll-restoration-id]");
  const row = title?.closest("tr, li");
  if (!scroller || !row) return;
  const box = scroller.getBoundingClientRect();
  const at = row.getBoundingClientRect();
  const above = at.top - box.top - HEAD_ROOM;
  const below = at.bottom - box.bottom + FOOT_ROOM;
  if (above < 0) scroller.scrollTop += above;
  else if (below > 0) scroller.scrollTop += below;
}

const withModifier = (event: { metaKey: boolean; ctrlKey: boolean; altKey: boolean }) =>
  event.metaKey || event.ctrlKey || event.altKey;

export function useGoalTableKeys({
  root,
  lines,
  activeKey,
  enabled,
  onToggle,
  onMove,
}: {
  root: RefObject<HTMLElement | null>;
  lines: readonly GoalLine[];
  activeKey: string | null;
  enabled: boolean;
  onToggle: (node: GoalNode, open: boolean) => void;
  onMove: (node: GoalNode) => void;
}) {
  const focusLine = (index: number): GoalNode | null => {
    const line = lines[Math.max(0, Math.min(lines.length - 1, index))];
    const title = line ? titleOf(root.current, line.key) : null;
    if (!line || !title) return null;
    title.focus({ preventScroll: true });
    bringIntoView(title);
    return line.node;
  };
  const enter = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.target !== document.body || event.defaultPrevented || withModifier(event)) return;
    if (event.key !== "j" && event.key !== "k") return;
    event.preventDefault();
    focusLine(lines.findIndex((line) => line.key === activeKey));
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: globalThis.KeyboardEvent) => enter(event);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled]);

  return (event: KeyboardEvent<HTMLElement>) => {
    const key = (event.target as HTMLElement).dataset["goalTitle"];
    if (key === undefined || withModifier(event) || event.shiftKey) return;
    const at = lines.findIndex((line) => line.key === key);
    const line = lines[at];
    if (!line) return;
    const move = (to: number) => {
      const node = focusLine(to);
      if (node && node !== line.node) onMove(node);
    };
    const branch = isBranch(line.node);
    const run: Record<string, () => void> = {
      ArrowDown: () => move(at + 1),
      j: () => move(at + 1),
      ArrowUp: () => move(at - 1),
      k: () => move(at - 1),
      Home: () => move(0),
      End: () => move(lines.length - 1),
      ArrowRight: () => {
        if (branch && !line.open) onToggle(line.node, true);
        else if (line.open && line.node.children.length > 0) move(at + 1);
      },
      ArrowLeft: () => {
        if (line.open) {
          onToggle(line.node, false);
          return;
        }
        const parent = lines.findLastIndex((l, index) => index < at && l.level < line.level);
        if (parent >= 0) move(parent);
      },
    };
    const action = run[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };
}
