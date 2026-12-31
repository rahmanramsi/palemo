import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";
import type { Task } from "@/api/generated/model/task";

export type MineActions = {
  grab: (event: PointerEvent, row: HTMLElement) => void;
  takeSwallowedClick: () => boolean;
  menu: (taskId: string | null) => void;
  moveTo: (task: Task, group: MyTaskGroupName) => void;
  step: (task: Task, by: 1 | -1) => void;
  rowLink: (taskId: string) => HTMLElement | null;
};
