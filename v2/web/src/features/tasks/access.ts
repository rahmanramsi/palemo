// Display-only task permission hints from `Task.permissions` (contract display hints; the server
// decides and 403/409 are still handled). `permissions` is still optional in the contract: a
// response without it shows no task actions (fail closed) instead of imitating the API's role rule.
import type { TaskDetail } from "@/api/generated/model/taskDetail";

export type TaskAccess = {
  /** Title, description, priority, assignee, dates (`can_edit`). */
  canManage: boolean;
  /** Status changes (`can_change_status`). */
  canWork: boolean;
  /** Checklist items (`can_manage_checklist`). */
  canManageChecklist: boolean;
  /** `can_delete`. */
  canDelete: boolean;
};

const NONE: TaskAccess = {
  canManage: false,
  canWork: false,
  canManageChecklist: false,
  canDelete: false,
};

export function useTaskAccess(task: Pick<TaskDetail, "permissions">): TaskAccess {
  const p = task.permissions;
  if (!p) return NONE;
  return {
    canManage: p.can_edit,
    canWork: p.can_change_status,
    canManageChecklist: p.can_manage_checklist,
    canDelete: p.can_delete,
  };
}
