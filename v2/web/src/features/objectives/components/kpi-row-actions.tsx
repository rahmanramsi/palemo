import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  ClipboardCheckIcon,
  GaugeIcon,
  LinkIcon,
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

/** KPI detail opens its knowledge picker on `#link-knowledge` (kpi-detail-page.tsx). */
const LINK_KNOWLEDGE_HASH = "link-knowledge";

/**
 * Row menu from `Kpi.permissions`: add check-in, update actual, link knowledge (opens the KPI page's
 * knowledge picker; also for the KPI's PIC), edit, delete (each shown only when true).
 */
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
  /** `permissions.can_checkin` (check-in KPIs only). */
  canCheckin?: boolean;
  onCheckin?: ((kpi: Kpi) => void) | undefined;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const checkin = canCheckin && onCheckin ? onCheckin : null;
  const canLinkKnowledge = kpi.permissions?.can_link_knowledge === true;
  if (!canEdit && !canDelete && !canUpdateActual && !checkin && !canLinkKnowledge) return null;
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
            {t`Add check-in`}
          </DropdownMenuItem>
        ) : null}
        {canUpdateActual ? (
          <DropdownMenuItem onClick={() => onUpdateActual(kpi)}>
            <GaugeIcon aria-hidden="true" />
            {t`Update actual`}
          </DropdownMenuItem>
        ) : null}
        {canLinkKnowledge ? (
          <DropdownMenuItem
            onClick={() =>
              void navigate({
                to: "/kpis/$kpiId",
                params: { kpiId: kpi.id },
                hash: LINK_KNOWLEDGE_HASH,
              })
            }
          >
            <LinkIcon aria-hidden="true" />
            {t`Link knowledge`}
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
