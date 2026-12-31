import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { UserSummary } from "@/api/generated/model/userSummary";
import type { TaskChanges } from "@/features/tasks/mutations";
import { orderedPics } from "@/shared/display/pic-avatars";
import type { TaskParent } from "@/shared/tasks/task-parent";
import { isSameParent } from "@/shared/tasks/task-parent-options";

export type TaskLockReason =
  "review" | "done" | "rejected" | "project_closed" | "subtask" | "year_closed";

export type TaskFieldAccess = {
  fields: boolean;
  reviewers: boolean;
  fieldsLock: TaskLockReason | null;
  reviewersLock: TaskLockReason | null;
};

type AccessTask = Pick<TaskDetail, "status" | "permissions"> & {
  context: Pick<TaskDetail["context"], "project_status">;
};

export function taskFieldAccess(task: AccessTask): TaskFieldAccess {
  const { status, permissions } = task;
  const projectClosed =
    task.context.project_status === "completed" || task.context.project_status === "cancelled";
  const closed =
    status === "done" || status === "rejected" ? status : projectClosed ? "project_closed" : null;
  const fields = permissions?.can_edit === true && closed === null && status !== "review";
  const reviewers = permissions?.can_set_reviewers === true && closed === null;
  return {
    fields,
    reviewers,
    fieldsLock: fields ? null : (closed ?? (status === "review" ? "review" : null)),
    reviewersLock: reviewers ? null : closed,
  };
}

export function partOfAccess(task: AccessTask & Pick<TaskDetail, "parent_task_id">): {
  open: boolean;
  lock: TaskLockReason | null;
} {
  const { fields, fieldsLock } = taskFieldAccess(task);
  if (!fields) return { open: false, lock: fieldsLock };
  if (task.permissions?.can_change_context === true) return { open: true, lock: null };
  return { open: false, lock: task.parent_task_id !== null ? "subtask" : "year_closed" };
}

export function taskParentOf(task: Pick<TaskDetail, "context" | "division_id">): TaskParent {
  const { context, division_id: divisionId } = task;
  if (context.project_id) {
    return {
      kind: "project",
      id: context.project_id,
      name: context.project_name ?? "",
      divisionId,
    };
  }
  if (context.kpi_id) {
    return { kind: "kpi", id: context.kpi_id, name: context.kpi_name ?? "", divisionId };
  }
  return { kind: "standalone", divisionId };
}

export function partOfChanges(
  task: Pick<TaskDetail, "context" | "division_id">,
  next: TaskParent,
): TaskChanges | null {
  if (isSameParent(taskParentOf(task), next)) return null;
  return {
    project_id: next.kind === "project" ? next.id : null,
    kpi_id: next.kind === "kpi" ? next.id : null,
  };
}

export function canToggleReviewRequired(task: AccessTask): boolean {
  return taskFieldAccess(task).fields && task.permissions?.can_change_review_required === true;
}

export function selfUnlessListed(
  userId: string | undefined,
  listed: readonly Pick<UserSummary, "id">[],
): string[] {
  return userId && !listed.some((p) => p.id === userId) ? [userId] : [];
}

export function ownReviewers(
  task: Pick<TaskDetail, "reviewers" | "reviewer_source">,
): UserSummary[] {
  return task.reviewer_source === "task" ? task.reviewers : [];
}

export function picsWithSupporting(
  task: Pick<TaskDetail, "assignees">,
  supporting: readonly UserSummary[],
): string[] {
  const primary = orderedPics(task.assignees)[0];
  return [...(primary ? [primary.id] : []), ...supporting.map((p) => p.id)];
}

export type FieldSaving = "idle" | "saving" | "blocked";

export function fieldSaving(
  pending: readonly TaskChanges[],
  fields: readonly (keyof TaskChanges)[],
): FieldSaving {
  if (pending.length === 0) return "idle";
  return pending.some((data) => fields.some((field) => field in data)) ? "saving" : "blocked";
}

export type TextBase = { version: number; text: string };

export type TextConflict =
  { kind: "saved" } | { kind: "retry"; base: TextBase } | { kind: "ask"; base: TextBase };

export function resolveTextConflict(base: TextBase, latest: TextBase, typed: string): TextConflict {
  if (latest.text === typed) return { kind: "saved" };
  return { kind: latest.text === base.text ? "retry" : "ask", base: latest };
}

const MAX_RESENDS = 3;

export async function saveText({
  base,
  typed,
  send,
  latest,
  isConflict,
}: {
  base: TextBase;
  typed: string;
  send: (version: number) => Promise<unknown>;
  latest: () => Promise<TextBase>;
  isConflict: (error: unknown) => boolean;
}): Promise<Exclude<TextConflict, { kind: "retry" }>> {
  let current = base;
  for (let resends = 0; ; resends++) {
    try {
      await send(current.version);
      return { kind: "saved" };
    } catch (error) {
      if (!isConflict(error) || resends >= MAX_RESENDS) throw error;
      const next = resolveTextConflict(current, await latest(), typed);
      if (next.kind !== "retry") return next;
      current = next.base;
    }
  }
}
