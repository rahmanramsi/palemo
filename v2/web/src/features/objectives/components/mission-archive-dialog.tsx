import { Plural, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { Division } from "@/api/generated/model/division";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import type { Mission } from "@/api/generated/model/mission";
import { toast } from "@/components/ui/toast-manager";
import { useMissionSummary } from "@/features/objectives/missions";
import { useUpdateDivisionStatement } from "@/features/objectives/mutations";
import { fetchLatestDivision } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function MissionArchiveDialog({
  open,
  onClose,
  division,
  mission,
}: {
  open: boolean;
  onClose: () => void;
  division: Division;
  mission: Mission;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const update = useUpdateDivisionStatement();
  const showError = useActionErrorToast();
  const [pending, setPending] = useState(false);
  const year = currentYear();
  const summary = useMissionSummary(open ? division.id : undefined, year);
  const objectives = summary.data?.items.find((i) => i.mission.id === mission.id)?.objective_count;
  const number = mission.number ?? "";
  const archive = () => {
    if (pending) return;
    setPending(true);
    const missions = division.missions
      .filter((m) => m.id !== mission.id)
      .map((m) => ({ id: m.id, text: m.text }));
    void (async () => {
      try {
        await update(division, { missions } as DivisionUpdate);
        toast.add({ type: "success", title: t`Mission archived` });
        onClose();
      } catch (e) {
        showError(e, () => fetchLatestDivision(queryClient, division.id));
      } finally {
        setPending(false);
      }
    })();
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t`Archive mission ${number}?`}
      description={<span className="[overflow-wrap:anywhere]">{mission.text}</span>}
      confirmLabel={t`Archive mission`}
      onConfirm={archive}
      destructive
      pending={pending}
    >
      <ul className="grid gap-1 text-sm text-muted-foreground">
        <li>{t`Objectives keep their archived mission`}</li>
        {objectives !== undefined ? (
          <li className="font-numeric tabular-nums">
            <Plural
              value={objectives}
              one={`# objective in ${year}`}
              other={`# objectives in ${year}`}
            />
          </li>
        ) : null}
      </ul>
    </ConfirmDialog>
  );
}
