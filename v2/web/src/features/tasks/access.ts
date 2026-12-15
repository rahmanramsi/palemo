import type { TaskDetail } from "@/api/generated/model/taskDetail";

export type TaskAccess = {
  canManage: boolean;
  canWork: boolean;
  canManageChecklist: boolean;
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
