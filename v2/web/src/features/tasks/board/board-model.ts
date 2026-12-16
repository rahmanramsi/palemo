import type { BoardColumn } from "@/api/generated/model/boardColumn";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import type { TaskCreateStatus } from "@/api/generated/model/taskCreateStatus";
import type { TaskMove } from "@/api/generated/model/taskMove";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import { taskFilterParams, type TaskFilters } from "@/features/tasks/filters/filter-model";

export const BOARD_PAGE_SIZE = 50;
export const BOARD_SUFFIX = "board";
export const ARCHIVE_SUFFIX = "board-archive";

export const boardColumns = ["todo", "in_progress", "review", "done"] as const;
export const boardColumnsWithRejected = [...boardColumns, "rejected"] as const;

export type BoardScope = {
  project_id?: string;
  assignee_id?: string;
  division_id?: string;
};

export type Placement = { after_id?: string; before_id?: string };

export type Decision = "approve" | "request_revision" | "reject";

export type MovePlan =
  | { kind: "none" }
  | { kind: "move"; status: TaskStatus; submit: boolean }
  | { kind: "decide"; decision: Decision }
  | { kind: "refuse"; reason: RefuseReason };

export type RefuseReason = "no_permission";

type MovableTask = Pick<Task, "status" | "permissions">;

const decisionFor: Partial<Record<TaskStatus, Decision>> = {
  done: "approve",
  rejected: "reject",
};

export function planMove(task: MovableTask, target: TaskStatus): MovePlan {
  if (task.status === target) return { kind: "none" };
  const targets = task.permissions?.move_targets ?? [];
  if (task.permissions?.can_move === true && targets.includes(target)) {
    return { kind: "move", status: target, submit: target === "review" };
  }
  const decision = decisionFor[target];
  if (task.status === "review" && decision && task.permissions?.can_move !== true) {
    return { kind: "decide", decision };
  }
  return { kind: "refuse", reason: "no_permission" };
}

export type ReviewMarkTask = Pick<
  Task,
  "status" | "review_required" | "revision_requested" | "awaiting_approval"
>;

export type ReviewMarkKind = "revision" | "requested";

export function reviewMarkKind(task: ReviewMarkTask): ReviewMarkKind | null {
  if (task.revision_requested) return "revision";
  if (
    task.review_required &&
    task.status !== "review" &&
    task.status !== "done" &&
    task.status !== "rejected"
  ) {
    return "requested";
  }
  return null;
}

export function canReorder(task: Pick<Task, "permissions">): boolean {
  return task.permissions?.can_move === true;
}

export function placementAt(ids: readonly string[], movingId: string, index: number): Placement {
  const before = ids.slice(0, index).filter((id) => id !== movingId);
  const after = ids.slice(index).filter((id) => id !== movingId);
  const placement: Placement = {};
  const above = before.at(-1);
  const below = after[0];
  if (above) placement.after_id = above;
  if (below) placement.before_id = below;
  return placement;
}

export function samePlace(ids: readonly string[], movingId: string, placement: Placement): boolean {
  const at = ids.indexOf(movingId);
  if (at < 0) return false;
  const above = ids[at - 1];
  const below = ids[at + 1];
  return above === placement.after_id && below === placement.before_id;
}

export type ReorderMoves = {
  up?: Placement;
  down?: Placement;
  top?: Placement;
  bottom?: Placement;
};

export function reorderMoves(ids: readonly string[], id: string): ReorderMoves {
  const at = ids.indexOf(id);
  if (at < 0) return {};
  const moves: ReorderMoves = {};
  if (at > 0) {
    moves.up = placementAt(ids, id, at - 1);
    moves.top = placementAt(ids, id, 0);
  }
  if (at < ids.length - 1) {
    moves.down = placementAt(ids, id, at + 2);
    moves.bottom = placementAt(ids, id, ids.length);
  }
  return moves;
}

export function insertAt<T extends { id: string }>(
  items: readonly T[],
  item: T,
  placement: Placement,
): T[] {
  const rest = items.filter((x) => x.id !== item.id);
  if (placement.after_id) {
    const i = rest.findIndex((x) => x.id === placement.after_id);
    if (i >= 0) return [...rest.slice(0, i + 1), item, ...rest.slice(i + 1)];
  }
  if (placement.before_id) {
    const i = rest.findIndex((x) => x.id === placement.before_id);
    if (i >= 0) return [...rest.slice(0, i), item, ...rest.slice(i)];
  }
  return [item, ...rest];
}

export type BoardLane = {
  key: string;
  status: TaskStatus;
  columnId: string | null;
  name: string | null;
};

type ColumnLike = Pick<BoardColumn, "id" | "name" | "category">;

function statusLane(status: TaskStatus): BoardLane {
  return { key: status, status, columnId: null, name: null };
}

export function standardLanes(showRejected: boolean): BoardLane[] {
  return (showRejected ? boardColumnsWithRejected : boardColumns).map(statusLane);
}

export function boardLanes(
  columns: readonly ColumnLike[] | null | undefined,
  showRejected: boolean,
): BoardLane[] {
  const custom = (columns ?? []).flatMap((c): BoardLane[] =>
    c.id ? [{ key: c.id, status: c.category, columnId: c.id, name: c.name }] : [],
  );
  if (custom.length === 0) return standardLanes(showRejected);
  return showRejected ? [...custom, statusLane("rejected")] : custom;
}

export function laneOf(
  task: Pick<Task, "status" | "board_column_id">,
  lanes: readonly BoardLane[],
): BoardLane | undefined {
  return (
    lanes.find(
      (l) => l.columnId !== null && l.columnId === task.board_column_id && l.status === task.status,
    ) ?? lanes.find((l) => l.status === task.status)
  );
}

export function planLaneMove(task: MovableTask, from: BoardLane, to: BoardLane): MovePlan {
  if (from.key === to.key) return { kind: "none" };
  if (from.status === to.status) {
    return canReorder(task)
      ? { kind: "move", status: to.status, submit: false }
      : { kind: "refuse", reason: "no_permission" };
  }
  return planMove(task, to.status);
}

export function laneTargets(
  task: MovableTask,
  from: BoardLane,
  lanes: readonly BoardLane[],
): BoardLane[] {
  return lanes.filter((l) => l.key !== from.key && planLaneMove(task, from, l).kind !== "refuse");
}

export function moveBody(from: BoardLane, to: BoardLane, placement: Placement): TaskMove {
  if (from.key !== to.key && to.columnId) return { column_id: to.columnId, ...placement };
  if (from.status !== to.status) return { status: to.status, ...placement };
  if (placement.after_id) return { after_id: placement.after_id, ...placement };
  return { before_id: placement.before_id ?? null, ...placement };
}

const archivableStatuses: readonly TaskStatus[] = ["done", "rejected"];

export function hidesArchived(status: TaskStatus): boolean {
  return archivableStatuses.includes(status);
}

export function canArchive(task: Pick<Task, "status" | "permissions" | "archived_at">): boolean {
  return hidesArchived(task.status) && canReorder(task) && !task.archived_at;
}

export function laneParams(
  scope: BoardScope,
  lane: BoardLane,
  filters: TaskFilters = {},
): ListTasksParams {
  return {
    ...scope,
    ...taskFilterParams(filters),
    ...(lane.columnId ? { board_column_id: lane.columnId } : { status: lane.status }),
    ...(hidesArchived(lane.status) ? { archived: false } : { ...openWorkOnly(scope) }),
    sort: "board",
    limit: BOARD_PAGE_SIZE,
  };
}

function openWorkOnly(scope: BoardScope): Pick<ListTasksParams, "open"> {
  return scope.project_id ? {} : { open: true };
}

export function archiveParams(scope: BoardScope, filters: TaskFilters = {}): ListTasksParams {
  return {
    ...scope,
    ...taskFilterParams(filters),
    archived: true,
    sort: "board",
    limit: BOARD_PAGE_SIZE,
  };
}

export type QuickAddTarget = { status: TaskCreateStatus } | { board_column_id: string };

const quickAddStatuses: readonly TaskStatus[] = ["todo", "in_progress", "done"];

export function quickAddTarget(lane: BoardLane): QuickAddTarget | null {
  if (!quickAddStatuses.includes(lane.status)) return null;
  if (lane.columnId) return { board_column_id: lane.columnId };
  return { status: lane.status as TaskCreateStatus };
}

type Paged<T> = { pages: { items: T[] }[] };

export function appendToPages<T extends { id: string }, D extends Paged<T>>(
  data: D | undefined,
  item: T,
): D | undefined {
  if (!data || data.pages.length === 0) return data;
  const last = data.pages.length - 1;
  return {
    ...data,
    pages: data.pages.map((p, i) => {
      const items = p.items.filter((x) => x.id !== item.id);
      return i === last ? { ...p, items: [...items, item] } : { ...p, items };
    }),
  };
}

export function withSessionCards<T extends { id: string }>(
  loaded: readonly T[],
  added: readonly T[],
): readonly T[] {
  if (added.length === 0) return loaded;
  const seen = new Set(loaded.map((x) => x.id));
  const extra = added.filter((x) => !seen.has(x.id));
  return extra.length === 0 ? loaded : [...loaded, ...extra];
}

export const BOARD_COLUMNS_MAX = 12;
export const BOARD_COLUMN_NAME_MAX = 40;
export const columnCategories = ["todo", "in_progress", "review", "done"] as const;

export type ColumnProblems = {
  tooMany: boolean;
  missing: BoardColumn["category"][];
  badNames: number[];
};

export function columnProblems(
  columns: readonly Pick<BoardColumn, "name" | "category">[],
): ColumnProblems | null {
  const tooMany = columns.length > BOARD_COLUMNS_MAX;
  const missing = columnCategories.filter((c) => !columns.some((col) => col.category === c));
  const badNames = columns.flatMap((col, i) => {
    const name = col.name.trim();
    return name.length === 0 || name.length > BOARD_COLUMN_NAME_MAX ? [i] : [];
  });
  if (!tooMany && missing.length === 0 && badNames.length === 0) return null;
  return { tooMany, missing, badNames };
}
