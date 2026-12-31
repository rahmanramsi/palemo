import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  CircleCheckIcon,
  HistoryIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
  XCircleIcon,
} from "lucide-react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { usePinDetailAction } from "@/app/shell/pins-section/pin-menu";
import { useRecordActivity } from "@/features/audit/record-activity-sheet";
import { useProjectAccess } from "@/features/projects/access";
import type { ProjectStatusAction } from "@/features/projects/components/project-status-dialog";
import type { DetailAction } from "@/shared/detail/detail-actions";

export function useProjectMenu({
  project,
  withBarActions,
  onStatusAction,
}: {
  project: ProjectDetail;
  withBarActions: boolean;
  onStatusAction: (action: ProjectStatusAction) => void;
}): DetailAction[] {
  const { t } = useLingui();
  const navigate = useNavigate();
  const access = useProjectAccess();
  const activity = useRecordActivity();
  const pin = usePinDetailAction({
    itemType: "project",
    itemId: project.id,
    divisionId: project.division_id,
  });
  const { status } = project;
  const active = status === "active";
  const canManage = access.canManage(project);

  const actions: (DetailAction | false | null | undefined)[] = [
    withBarActions && {
      id: "activity",
      label: t`Open activity`,
      icon: HistoryIcon,
      onSelect: activity.open,
    },
    withBarActions &&
      canManage &&
      active && {
        id: "edit",
        label: t`Edit project`,
        icon: PencilIcon,
        onSelect: () =>
          void navigate({ to: "/projects/$projectId/edit", params: { projectId: project.id } }),
      },
    pin,
    active &&
      access.canComplete(project) && {
        id: "complete",
        label: t`Complete project`,
        icon: CircleCheckIcon,
        onSelect: () => onStatusAction("complete"),
      },
    status === "completed" &&
      access.canReopen(project) && {
        id: "reopen",
        label: t`Reopen project`,
        icon: RotateCcwIcon,
        onSelect: () => onStatusAction("reopen"),
      },
    status === "cancelled" &&
      canManage && {
        id: "reactivate",
        label: t`Reactivate project`,
        icon: RotateCcwIcon,
        onSelect: () => onStatusAction("reactivate"),
      },
    active &&
      canManage && {
        id: "cancel",
        label: t`Cancel project`,
        icon: XCircleIcon,
        destructive: true,
        onSelect: () => onStatusAction("cancel"),
      },
    status !== "completed" &&
      access.canDelete(project) && {
        id: "delete",
        label: t`Delete project`,
        icon: Trash2Icon,
        destructive: true,
        disabledReason: project.has_tasks ? t`Still has tasks` : undefined,
        onSelect: () => onStatusAction("delete"),
      },
  ];
  return actions.filter((action): action is DetailAction => Boolean(action));
}
