import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { Suspense, useState } from "react";

import type { Objective } from "@/api/generated/model/objective";
import { toast } from "@/components/ui/toast-manager";
import { ObjectiveRowActions } from "@/features/objectives/components/objective-row-actions";
import { useDeleteObjective } from "@/features/objectives/mutations";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ObjectiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/objective-dialog"),
);
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));

export function useObjectiveDialogs({
  divisionId,
  year,
  missionId,
  canCreate,
  canManage,
}: {
  divisionId: string;
  year: number;
  missionId: string | undefined;
  canCreate: boolean;
  canManage: boolean;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const newOverlay = useOverlayParam("new");
  const editOverlay = useOverlayParam("edit");
  const createOpen = newOverlay.value === "objective";
  const editId = editOverlay.value;
  const dialogOpen = (canCreate && createOpen) || (canManage && editId !== undefined);
  const dialogMounted = useMountAfterFirstOpen(dialogOpen);
  const [shownEditId, setShownEditId] = useState(editId);
  if (editId !== undefined && editId !== shownEditId) setShownEditId(editId);
  const [shownCreate, setShownCreate] = useState(createOpen);
  if (dialogOpen && createOpen !== shownCreate) setShownCreate(createOpen);
  const [createMissionId, setCreateMissionId] = useState<string | undefined>(undefined);

  const del = useDeleteObjective();
  const [toDelete, setToDelete] = useState<{ objective: Objective; seq: number } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);
  const deleteName = toDelete?.objective.name ?? "";
  const kpiCount = toDelete?.objective.kpis.length ?? 0;

  const openCreated = (objective: Objective) => {
    newOverlay.close({ force: true });
    toast.add({
      type: "success",
      title: t`Objective added`,
      timeout: 8000,
      actionProps: {
        children: t`Open`,
        onClick: () =>
          void navigate({
            to: "/objectives/$objectiveId",
            params: { objectiveId: objective.id },
          }),
      },
    });
  };

  const rowActions = (objective: Objective) => (
    <ObjectiveRowActions
      objective={objective}
      onEdit={objective.permissions?.can_edit === true ? (o) => editOverlay.open(o.id) : undefined}
      onDelete={
        objective.permissions?.can_delete === true
          ? (o) => {
              setToDelete((before) => ({ objective: o, seq: (before?.seq ?? 0) + 1 }));
              setDeleteOpen(true);
            }
          : undefined
      }
    />
  );

  const dialogs = (
    <>
      {dialogMounted ? (
        <Suspense fallback={null}>
          <ObjectiveDialog
            open={dialogOpen}
            onClose={(options) =>
              shownCreate ? newOverlay.close(options) : editOverlay.close(options)
            }
            objectiveId={shownCreate ? undefined : shownEditId}
            divisionId={divisionId}
            year={year}
            missionId={createMissionId ?? missionId}
            onCreated={openCreated}
          />
        </Suspense>
      ) : null}
      {deleteMounted && toDelete ? (
        <Suspense fallback={null}>
          <DeleteDialog
            key={toDelete.seq}
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t`Delete objective “${deleteName}”?`}
            description={
              kpiCount > 0
                ? plural(kpiCount, { one: "Still has # KPI", other: "Still has # KPIs" })
                : t`Can’t be undone`
            }
            confirmLabel={t`Delete objective`}
            onConfirm={async () => {
              await del.remove(toDelete.objective);
              toast.add({ type: "success", title: t`Objective deleted` });
            }}
          />
        </Suspense>
      ) : null}
    </>
  );

  return {
    openCreate: (forMission?: string) => {
      setCreateMissionId(forMission);
      newOverlay.open("objective");
    },
    rowActions: canManage ? rowActions : undefined,
    dialogs,
  };
}
