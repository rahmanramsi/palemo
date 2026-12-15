import type { Project } from "@/api/generated/model/project";
import { useSession } from "@/app/session";

type ProjectLike = Pick<Project, "permissions">;

export function useProjectAccess() {
  const { me } = useSession();
  return {
    me,
    canCreate: me?.permissions.create_projects === true,
    canManage: (project: ProjectLike) => project.permissions?.can_edit === true,
    canComplete: (project: ProjectLike) => project.permissions?.can_complete === true,
    canReopen: (project: ProjectLike) => project.permissions?.can_reopen === true,
    canDelete: (project: ProjectLike) => project.permissions?.can_delete === true,
    canManagePeople: (project: ProjectLike) => project.permissions?.can_manage_people === true,
    canCreateTasks: (project: ProjectLike) => project.permissions?.can_create_tasks === true,
    canManageTemplates: me ? me.permissions.manage_templates : true,
  };
}
