import type { TaskDetail } from "@/api/generated/model/taskDetail";

export type TaskAccess = {
  canManage: boolean;
  canWork: boolean;
  canDelete: boolean;
};

const NONE: TaskAccess = {
  canManage: false,
  canWork: false,
  canDelete: false,
};

export function useTaskAccess(task: Pick<TaskDetail, "permissions">): TaskAccess {
  const p = task.permissions;
  if (!p) return NONE;
  return {
    canManage: p.can_edit,
    canWork: p.can_change_status,
    canDelete: p.can_delete,
  };
}
