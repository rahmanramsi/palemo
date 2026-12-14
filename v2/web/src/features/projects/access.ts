// Display-only access hints (the API authorizes every request; 403/404 are handled on each screen).
// Per-project actions use `Project.permissions` (contract display hints). The field is still
// optional in the contract: a response without it shows no project actions (fail closed).
// Create/templates use `/me.permissions`; the division choice in "New project" uses
// `Division.permissions.can_create_project` (shared division lookup). The server's 403 is final.
import type { Project } from "@/api/generated/model/project";
import { useSession } from "@/app/session";

type ProjectLike = Pick<Project, "permissions">;

export function useProjectAccess() {
  const { me } = useSession();
  return {
    me,
    /**
     * Show every "Create project" entry (`/me.permissions.create_projects`; false for admins).
     * Fail closed while /me is unknown, so an admin never sees the button flash.
     */
    canCreate: me?.permissions.create_projects === true,
    /** Edit, cancel, reactivate (`permissions.can_edit`). */
    canManage: (project: ProjectLike) => project.permissions?.can_edit === true,
    /** "Complete project" (`permissions.can_complete`: active, every live task done/rejected, no pending review). */
    canComplete: (project: ProjectLike) => project.permissions?.can_complete === true,
    /** "Reopen project" for a completed project (`permissions.can_reopen`, admin/manager). */
    canReopen: (project: ProjectLike) => project.permissions?.can_reopen === true,
    /** Delete (`permissions.can_delete`). */
    canDelete: (project: ProjectLike) => project.permissions?.can_delete === true,
    /** "Manage people" (`permissions.can_manage_people`). */
    canManagePeople: (project: ProjectLike) => project.permissions?.can_manage_people === true,
    /** "Add task" in this project (`permissions.can_create_tasks`). */
    canCreateTasks: (project: ProjectLike) => project.permissions?.can_create_tasks === true,
    /** Show template create/delete (contract: manager, admin). The API decides (403). */
    canManageTemplates: me ? me.permissions.manage_templates : true,
  };
}
