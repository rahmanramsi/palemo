import { Suspense, useState } from "react";

import type { Division } from "@/api/generated/model/division";
import { useObjectiveAccess } from "@/features/objectives/access";
import type { StatementFocus } from "@/features/objectives/components/statement-dialog";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const StatementDialog = lazyWithRetry(
  () => import("@/features/objectives/components/statement-dialog"),
);

export function DivisionStatementDialog({ division }: { division: Division }) {
  const canEdit = useObjectiveAccess().canEditStatement(division);
  const about = useOverlayParam("about");
  const editMission = useOverlayParam("editMission");
  const missionId = division.missions.find((m) => m.id === editMission.value)?.id;
  const focus = canEdit ? focusFrom(about.value, missionId) : null;
  const [lastFocus, setLastFocus] = useState(focus);
  if (focus && JSON.stringify(focus) !== JSON.stringify(lastFocus)) setLastFocus(focus);
  const mounted = useMountAfterFirstOpen(focus !== null);
  if (!mounted || !lastFocus) return null;
  return (
    <Suspense fallback={null}>
      <StatementDialog
        open={focus !== null}
        onClose={lastFocus.kind === "mission" ? editMission.close : about.close}
        division={division}
        focus={lastFocus}
      />
    </Suspense>
  );
}

function focusFrom(
  about: string | undefined,
  missionId: string | undefined,
): StatementFocus | null {
  if (about === "vision") return { kind: "vision" };
  if (about === "mission") return { kind: "new-mission" };
  return missionId === undefined ? null : { kind: "mission", missionId };
}
