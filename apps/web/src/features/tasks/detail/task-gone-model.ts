import type { Me } from "@/api/generated/model/me";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskPermissions } from "@/api/generated/model/taskPermissions";

export type GoneTask = "checking" | "deleted" | "revoked";

type Viewer = Pick<Me, "tenant_role" | "memberships">;

export function readsDivision(viewer: Viewer, divisionId: string): boolean {
  return (
    viewer.tenant_role !== null || viewer.memberships.some((m) => m.division_id === divisionId)
  );
}

export function goneReason({
  status,
  viewer,
  viewerFailed,
  divisionId,
}: {
  status: number | null;
  viewer: Viewer | null;
  viewerFailed: boolean;
  divisionId: string;
}): GoneTask | null {
  if (status === 403) return "revoked";
  if (status !== 404) return null;
  if (viewerFailed) return "revoked";
  if (!viewer) return "checking";
  return readsDivision(viewer, divisionId) ? "deleted" : "revoked";
}

const noPermissions: TaskPermissions = {
  can_change_context: false,
  can_label: false,
  can_archive: false,
  can_set_parent: false,
  can_create_subtask: false,
  can_set_reviewers: false,
  can_edit: false,
  can_change_status: false,
  can_submit: false,
  can_delete: false,
  can_track_time: false,
  can_move: false,
  can_change_review_required: false,
  move_targets: [],
};

export function withoutPermissions(task: TaskDetail): TaskDetail {
  return {
    ...task,
    permissions: noPermissions,
    reviews: task.reviews.map((review) => ({
      ...review,
      permissions: { can_decide: false, can_approve: false },
    })),
  };
}
