import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import type { ListMyAssignedTasksParams } from "@/api/generated/model/listMyAssignedTasksParams";
import type { MyTaskGroup } from "@/api/generated/model/myTaskGroup";
import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";
import type { MyTaskPlace } from "@/api/generated/model/myTaskPlace";
import type { Task } from "@/api/generated/model/task";
import { BOARD_PAGE_SIZE, placementAt, type Placement } from "@/features/tasks/board/board-model";
import { taskFilterParams, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { MINE_SUFFIX } from "@/shared/lib/task-list-kinds";

export { MINE_SUFFIX };

export const mineGroups = [
  "new",
  "today",
  "next_week",
  "later",
] as const satisfies readonly MyTaskGroupName[];

export type MineTasks = { pages: MyTaskGroup[] };
export type MineSpot = { group: MyTaskGroupName; placement: Placement };

export function mineParams(divisionId: string, filters: TaskFilters): ListMyAssignedTasksParams {
  const { q, due, label_id, project_id } = taskFilterParams(filters);
  return {
    division_id: divisionId,
    ...(q ? { q } : {}),
    ...(due ? { due: due as NonNullable<ListMyAssignedTasksParams["due"]> } : {}),
    ...(label_id ? { label_id } : {}),
    ...(project_id ? { project_id } : {}),
    limit: BOARD_PAGE_SIZE,
  };
}

export const mineKey = (params: ListMyAssignedTasksParams) =>
  [...getListTasksQueryKey(params), MINE_SUFFIX] as const;

const idsOf = (page: MyTaskGroup | undefined) => page?.items.map((task) => task.id) ?? [];

const pageOf = (data: MineTasks, group: MyTaskGroupName) =>
  data.pages.find((page) => page.group === group);

export function groupOfTask(data: MineTasks, taskId: string): MyTaskGroup | undefined {
  return data.pages.find((page) => page.items.some((task) => task.id === taskId));
}

export function spotOf(data: MineTasks, taskId: string): MineSpot | null {
  const page = groupOfTask(data, taskId);
  if (!page) return null;
  const ids = idsOf(page);
  return { group: page.group, placement: placementAt(ids, taskId, ids.indexOf(taskId)) };
}

export function spotAtIndex(
  data: MineTasks,
  taskId: string,
  group: MyTaskGroupName,
  index: number,
): MineSpot {
  const others = idsOf(pageOf(data, group)).filter((id) => id !== taskId);
  return { group, placement: placementAt(others, taskId, index) };
}

export function stepNeedsMore(data: MineTasks, taskId: string, by: 1 | -1): boolean {
  const page = groupOfTask(data, taskId);
  return by === 1 && Boolean(page?.next_cursor) && page?.items.at(-1)?.id === taskId;
}

export function stepSpot(data: MineTasks, taskId: string, by: 1 | -1): MineSpot | null {
  const page = groupOfTask(data, taskId);
  if (!page) return null;
  const at = idsOf(page).indexOf(taskId) + by;
  if (at >= 0 && at < page.items.length) return spotAtIndex(data, taskId, page.group, at);
  if (stepNeedsMore(data, taskId, by)) return null;
  const next = mineGroups[mineGroups.indexOf(page.group) + by];
  if (!next) return null;
  return spotAtIndex(data, taskId, next, by === 1 ? 0 : idsOf(pageOf(data, next)).length);
}

export function isSameSpot(data: MineTasks, taskId: string, to: MineSpot): boolean {
  const from = spotOf(data, taskId);
  if (from?.group !== to.group) return false;
  const { after_id: above, before_id: below } = to.placement;
  if (!above && !below) {
    const page = pageOf(data, to.group);
    return !page?.next_cursor && page?.items.at(-1)?.id === taskId;
  }
  return above === from.placement.after_id && below === from.placement.before_id;
}

function placedIn(page: MyTaskGroup, task: Task, { after_id, before_id }: Placement): MyTaskGroup {
  const ids = idsOf(page);
  const total = page.total + 1;
  if (!after_id && !before_id && page.next_cursor) return { ...page, total };
  const above = after_id ? ids.indexOf(after_id) : -1;
  const below = before_id ? ids.indexOf(before_id) : -1;
  const at = above >= 0 ? above + 1 : below >= 0 ? below : ids.length;
  return { ...page, total, items: page.items.toSpliced(at, 0, task) };
}

export function withTaskPlaced(
  data: MineTasks | undefined,
  task: Task,
  to: MineSpot,
): MineTasks | undefined {
  if (!data) return data;
  const from = groupOfTask(data, task.id)?.group ?? task.my_place?.group;
  return {
    ...data,
    pages: data.pages.map((page) => {
      const rest =
        page.group === from
          ? {
              ...page,
              total: Math.max(0, page.total - 1),
              items: page.items.filter((item) => item.id !== task.id),
            }
          : page;
      return page.group === to.group ? placedIn(rest, task, to.placement) : rest;
    }),
  };
}

export function withSavedPlace(
  data: MineTasks | undefined,
  taskId: string,
  place: MyTaskPlace,
): MineTasks | undefined {
  if (!data || !groupOfTask(data, taskId)) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((task) => (task.id === taskId ? { ...task, my_place: place } : task)),
    })),
  };
}

export function withKeptRows(
  first: MyTaskGroup,
  shown: MyTaskGroup | undefined,
  changed: ReadonlySet<string> | null,
): MyTaskGroup | null {
  const size = first.items.length;
  if (!shown || shown.items.length <= size) return first;
  if (!changed || !first.next_cursor || shown.total !== first.total) return null;
  if (first.items.some((task, index) => task.id !== shown.items[index]?.id)) return null;
  const rest = shown.items.slice(size);
  if (rest.some((task) => changed.has(task.id))) return null;
  return { ...first, items: [...first.items, ...rest], next_cursor: shown.next_cursor };
}

export function withNextPage(
  data: MineTasks | undefined,
  cursor: string,
  next: MyTaskGroup,
): MineTasks | undefined {
  if (!data) return data;
  const shown = new Set(data.pages.flatMap(idsOf));
  return {
    ...data,
    pages: data.pages.map((page) =>
      page.group === next.group && page.next_cursor === cursor
        ? {
            ...page,
            total: next.total,
            items: [...page.items, ...next.items.filter((task) => !shown.has(task.id))],
            next_cursor: next.next_cursor,
          }
        : page,
    ),
  };
}
