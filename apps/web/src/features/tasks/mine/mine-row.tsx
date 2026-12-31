import { useLingui } from "@lingui/react/macro";
import { ListTreeIcon } from "lucide-react";
import type {
  DragEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";

import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";
import type { Task } from "@/api/generated/model/task";
import type { MineActions } from "@/features/tasks/mine/mine-actions";

export type MineRow = {
  group: MyTaskGroupName;
  lifted: boolean;
  line: "above" | "below" | null;
  menuOpen: boolean;
  actions: MineActions;
};

export function isSameMineRow(a: MineRow | undefined, b: MineRow | undefined): boolean {
  if (!a || !b) return a === b;
  return (
    a.group === b.group &&
    a.lifted === b.lifted &&
    a.line === b.line &&
    a.menuOpen === b.menuOpen &&
    a.actions === b.actions
  );
}

const lineClass =
  "before:pointer-events-none before:absolute before:inset-x-2 before:z-20 before:h-0.5 before:rounded-full before:bg-ring";
export const mineLineAboveClass = `${lineClass} before:top-0`;
export const mineLineBelowClass = `${lineClass} before:bottom-0`;
export const mineRowClass =
  "group/row select-none [-webkit-touch-callout:none] group-data-dragging/mine:cursor-grabbing";

export function mineRowProps(task: Task, actions: MineActions) {
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (!(event.target instanceof Element) || event.target.closest("button")) return;
      if (event.currentTarget.contains(event.target)) {
        actions.grab(event.nativeEvent, event.currentTarget);
      }
    },
    onClickCapture: (event: MouseEvent) => {
      if (event.detail === 0 || !actions.takeSwallowedClick()) return;
      event.preventDefault();
      event.stopPropagation();
    },
    onDragStart: (event: DragEvent) => event.preventDefault(),
    onContextMenu: (event: MouseEvent) => {
      if (window.matchMedia("(pointer: coarse)").matches) event.preventDefault();
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (!(event.target instanceof Element) || !event.target.matches("a[data-task-open]")) return;
      if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
        event.preventDefault();
        actions.menu(task.id);
        return;
      }
      if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
      event.preventDefault();
      actions.step(task, event.key === "ArrowUp" ? -1 : 1);
    },
  };
}

export function ParentName({ parent }: { parent: string }) {
  const { t } = useLingui();
  const label = t`Sub-task of ${parent}`;
  return (
    <span
      title={label}
      className="flex min-w-0 items-center gap-1 text-[0.8125rem] text-foreground"
    >
      <ListTreeIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" dir="auto" className="min-w-0 truncate">
        {parent}
      </span>
    </span>
  );
}
