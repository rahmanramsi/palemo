import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  ClipboardCheckIcon,
  GaugeIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";

import type { Kpi } from "@/api/generated/model/kpi";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function KpiRowActions({
  kpi,
  canEdit,
  canDelete,
  canUpdateActual,
  onUpdateActual,
  onDelete,
  canCheckin = false,
  onCheckin,
}: {
  kpi: Kpi;
  canEdit: boolean;
  canDelete: boolean;
  canUpdateActual: boolean;
  onUpdateActual: (kpi: Kpi) => void;
  onDelete: (kpi: Kpi) => void;
  canCheckin?: boolean;
  onCheckin?: ((kpi: Kpi) => void) | undefined;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const checkin = canCheckin && onCheckin ? onCheckin : null;
  if (!canEdit && !canDelete && !canUpdateActual && !checkin) return null;
  const name = kpi.name;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t`Actions for ${name}`}
            className="pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {checkin ? (
          <DropdownMenuItem onClick={() => checkin(kpi)}>
            <ClipboardCheckIcon aria-hidden="true" />
            {t`Record actual`}
          </DropdownMenuItem>
        ) : null}
        {canUpdateActual ? (
          <DropdownMenuItem onClick={() => onUpdateActual(kpi)}>
            <GaugeIcon aria-hidden="true" />
            {t`Update actual`}
          </DropdownMenuItem>
        ) : null}
        {canEdit ? (
          <DropdownMenuItem
            onClick={() =>
              void navigate({
                to: "/objectives/$objectiveId/kpis/$kpiId/edit",
                params: { objectiveId: kpi.objective_id, kpiId: kpi.id },
              })
            }
          >
            <PencilIcon aria-hidden="true" />
            {t`Edit KPI`}
          </DropdownMenuItem>
        ) : null}
        {canDelete ? (
          <DropdownMenuItem variant="destructive" onClick={() => onDelete(kpi)}>
            <Trash2Icon aria-hidden="true" />
            {t`Delete KPI`}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
