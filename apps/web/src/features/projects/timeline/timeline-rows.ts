import type { ProjectTimelineGroup } from "@/api/generated/model/projectTimelineGroup";
import type { Task } from "@/api/generated/model/task";
import { TaskStatus } from "@/api/generated/model/taskStatus";
import { dueOf, startOfTask } from "@/features/tasks/calendar/calendar-layout";
import { dayNo } from "@/features/projects/timeline/timeline-days";

export type TimelineGroupBy = "status" | "assignee";
export const NO_PIC = "none";

export type TimelineRow = {
  key: string;
  group: string;
  task: Task;
  at: number;
  from: number;
  to: number;
};
export type TimelineGroup = ProjectTimelineGroup & {
  folded: boolean;
  adds: boolean;
  top: number;
  height: number;
  rows: TimelineRow[];
};

const statusOrder: readonly string[] = [
  TaskStatus.backlog,
  TaskStatus.todo,
  TaskStatus.in_progress,
  TaskStatus.review,
  TaskStatus.blocked,
  TaskStatus.done,
  TaskStatus.rejected,
];

export const rowKey = (group: string, taskId: string) => `${group}/${taskId}`;

export function groupKeysOf(task: Pick<Task, "status" | "assignees">, by: TimelineGroupBy) {
  if (by === "status") return [task.status as string];
  return task.assignees.length > 0 ? task.assignees.map(({ id }) => id) : [NO_PIC];
}

export function emptyGroup(
  key: string,
  by: TimelineGroupBy,
  people: Task["assignees"] = [],
): ProjectTimelineGroup {
  const person = people.find(({ id }) => id === key);
  return {
    key,
    status: by === "status" ? (key as TaskStatus) : null,
    assignee: person ? { id: person.id, name: person.name } : null,
    total: 0,
  };
}

function inOrder(a: ProjectTimelineGroup, b: ProjectTimelineGroup): number {
  if (a.status && b.status) return statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status);
  if (!a.assignee || !b.assignee) return Number(!a.assignee) - Number(!b.assignee);
  return a.assignee.name.localeCompare(b.assignee.name) || (a.key < b.key ? -1 : 1);
}

export function withGroup(
  groups: readonly ProjectTimelineGroup[],
  group: ProjectTimelineGroup,
): ProjectTimelineGroup[] {
  const at = groups.findIndex((other) => inOrder(group, other) < 0);
  return groups.toSpliced(at < 0 ? groups.length : at, 0, group);
}

export function layoutGroups({
  groups,
  rowOf,
  tasks,
  by,
  folded,
  canAdd,
}: {
  groups: readonly ProjectTimelineGroup[];
  rowOf: Readonly<Record<string, number>>;
  tasks: readonly Task[];
  by: TimelineGroupBy;
  folded: readonly string[];
  canAdd: boolean;
}): TimelineGroup[] {
  const always = by === "status" ? TaskStatus.todo : NO_PIC;
  const shown =
    canAdd && !groups.some(({ key }) => key === always)
      ? withGroup(groups, emptyGroup(always, by))
      : groups;
  const rows = new Map<string, TimelineRow[]>();
  for (const task of tasks) {
    if (!task.due_date) continue;
    for (const group of groupKeysOf(task, by)) {
      const key = rowKey(group, task.id);
      const at = rowOf[key];
      if (at === undefined) continue;
      const row = { key, group, task, at };
      const placed = { ...row, from: dayNo(startOfTask(task)), to: dayNo(dueOf(task)) };
      const list = rows.get(group);
      if (list) list.push(placed);
      else rows.set(group, [placed]);
    }
  }
  let top = 0;
  return shown.map((group) => {
    const isFolded = folded.includes(group.key);
    const adds = canAdd && !isFolded && group.status !== TaskStatus.rejected;
    const height = isFolded ? 1 : Math.max(1, group.total + (adds ? 1 : 0));
    const start = top;
    top += height;
    const own = isFolded ? [] : (rows.get(group.key) ?? []);
    return {
      ...group,
      folded: isFolded,
      adds,
      top: start,
      height,
      rows: own.map((row) => ({ ...row, at: start + row.at })).toSorted((a, b) => a.at - b.at),
    };
  });
}
