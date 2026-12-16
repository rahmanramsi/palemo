import { Trans, useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, useLocation } from "@tanstack/react-router";
import { ClipboardCheckIcon, PlusIcon, ScaleIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Kpi } from "@/api/generated/model/kpi";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import {
  KpiActualCompact,
  KpiCard,
  KpiName,
  KpiRiskMark,
  KpiScore,
  KpiTargetValue,
} from "@/features/objectives/components/kpi-cells";
import { KpiRowActions } from "@/features/objectives/components/kpi-row-actions";
import { KpiTasks } from "@/features/objectives/components/kpi-tasks";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import {
  useWeightEditor,
  type WeightEditorParts,
} from "@/features/objectives/components/weight-editor";
import { useCheckinOverlay } from "@/features/objectives/checkins";
import { useDeleteKpi } from "@/features/objectives/mutations";
import { useObjectiveKpis } from "@/features/objectives/queries";
import { currentYear, yearElapsedPercent } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";
import { ViewAllLabel, viewAllLinkClass } from "@/shared/detail/view-all-link";

const ActualDialog = lazyWithRetry(() => import("@/features/objectives/components/actual-dialog"));
const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));
const CheckinDialog = lazyWithRetry(
  () => import("@/features/objectives/components/checkin-dialog"),
);

const KPI_LIMIT = 50;
const KPI_PREVIEW = 10;

const routeApi = getRouteApi("/_app/objectives/$objectiveId/");

export function KpiSection({
  objective,
  onEditingWeightsChange,
}: {
  objective: ObjectiveDetail;
  onEditingWeightsChange?: (editing: boolean) => void;
}) {
  const { t } = useLingui();
  const checkinLabel = (name: string) => t`Record actual for ${name}`;
  const query = useObjectiveKpis(objective.id);
  const kpis = query.data?.items ?? [];
  const showAll = routeApi.useSearch({ select: (s) => s.kpis === "all" });
  const hash = useLocation({ select: (l) => l.hash });
  const linkedIndex = kpis.findIndex((k) => hash === `kpi-${k.id}`);
  const preview = !showAll && linkedIndex < KPI_PREVIEW;
  const shown = preview ? kpis.slice(0, KPI_PREVIEW) : kpis;
  const shownQuery =
    query.data && shown.length !== kpis.length
      ? { ...query, data: { ...query.data, items: shown } }
      : query;
  const year = objective.year;
  const showRisk = kpis.length > 1;
  const perms = objective.permissions;
  const canEdit = perms?.can_manage_kpis === true;
  const canWeights = perms?.can_manage_weights === true;
  const canUpdateManualActual = (kpi: Kpi) =>
    kpi.permissions?.can_update_actual === true && kpi.actual_source_v2 === "manual";
  const [editingWeights, setEditingWeights] = useState(false);
  const setWeightsRef = useRef<HTMLButtonElement>(null);
  const restoreWeightsFocus = useRef(false);
  useEffect(() => {
    if (!editingWeights && restoreWeightsFocus.current) {
      restoreWeightsFocus.current = false;
      setWeightsRef.current?.focus();
    }
  }, [editingWeights]);
  useEffect(() => {
    onEditingWeightsChange?.(editingWeights);
  }, [editingWeights, onEditingWeightsChange]);

  const canCheckin = (kpi: Kpi) => kpi.permissions?.can_checkin === true;
  const scored = kpis.filter((k) => !k.monitoring);
  const checkin = useCheckinOverlay();
  const checkinKpi = kpis.find((k) => k.id === checkin.kpiId);
  const checkinOpen =
    checkin.checkin === "new" &&
    checkin.kpiId !== undefined &&
    query.data !== undefined &&
    (checkinKpi === undefined || canCheckin(checkinKpi));
  const checkinMounted = useMountAfterFirstOpen(checkinOpen);
  const openCheckin = (k: Kpi) => checkin.open({ kpi: k.id, checkin: "new" });
  const actualOverlay = useOverlayParam("actual");
  const taskOverlay = useOverlayParam("task");
  const actualKpi = kpis.find((k) => k.id === actualOverlay.value);
  const taskKpi = kpis.find((k) => k.id === taskOverlay.value);
  const actualOpen = actualKpi !== undefined && canUpdateManualActual(actualKpi);
  const taskOpen = taskKpi !== undefined && canEdit;
  const actualMounted = useMountAfterFirstOpen(actualOpen);
  const taskMounted = useMountAfterFirstOpen(taskOpen);
  const [shownActual, setShownActual] = useState(actualKpi);
  if (actualKpi && actualKpi !== shownActual) setShownActual(actualKpi);
  const [shownTask, setShownTask] = useState(taskKpi);
  if (taskKpi && taskKpi !== shownTask) setShownTask(taskKpi);

  const del = useDeleteKpi(objective.id);
  const [toDelete, setToDelete] = useState<{ kpi: Kpi; seq: number } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);
  const deleteName = toDelete?.kpi.name ?? "";

  const actions = (kpi: Kpi) => (
    <KpiRowActions
      kpi={kpi}
      canEdit={kpi.permissions?.can_edit === true}
      canDelete={kpi.permissions?.can_delete === true}
      canUpdateActual={canUpdateManualActual(kpi)}
      onUpdateActual={(k) => actualOverlay.open(k.id)}
      canCheckin={canCheckin(kpi)}
      onCheckin={openCheckin}
      onDelete={(k) => {
        setToDelete((prev) => ({ kpi: k, seq: (prev?.seq ?? 0) + 1 }));
        setDeleteOpen(true);
      }}
    />
  );
  const canLinkKnowledge = (kpi: Kpi) => kpi.permissions?.can_link_knowledge === true;
  const hasActions =
    canEdit ||
    kpis.some(canUpdateManualActual) ||
    kpis.some(canCheckin) ||
    kpis.some(canLinkKnowledge);
  const stopEditingWeights = () => {
    restoreWeightsFocus.current = true;
    setEditingWeights(false);
  };
  const addLink =
    canEdit && kpis.length < KPI_LIMIT ? (
      <Link
        to="/objectives/$objectiveId/kpis/new"
        params={{ objectiveId: objective.id }}
        className={buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" })}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Add KPI`}
      </Link>
    ) : null;

  const kpiTable = (editing: WeightEditorParts | null) => (
    <DataTable<Kpi>
      cardsBelow="container"
      caption={t`KPIs ${year}`}
      errorTitle={t`KPIs couldn’t be loaded`}
      query={editing ? query : shownQuery}
      getRowKey={(k) => k.id}
      rowClassName="h-16"
      skeletonRows={3}
      cardSkeletonClassName="h-[15rem]"
      columns={[
        {
          id: "name",
          header: t`KPI`,
          rowHeader: true,
          minWidth: "14rem",
          cell: (k) => (
            <KpiName
              kpi={k}
              withMeta={editing !== null}
              plain={editing === null}
              weightSlot={editing && !k.monitoring ? editing.input(k, "row") : undefined}
            />
          ),
        },
        {
          id: "target",
          header: t`Target`,
          align: "end",
          width: "8.5rem",
          cell: (k) => <KpiTargetValue kpi={k} />,
        },
        {
          id: "actual",
          header: kpis.every((k) => k.actual_source_v2 === "checkins")
            ? t`Actual to date`
            : t`Actual`,
          align: "end",
          width: "10rem",
          cell: (k) => <KpiActualCompact kpi={k} />,
        },
        {
          id: "achievement",
          header: t`Achievement`,
          width: "9.5rem",
          cell: (k) => <KpiScore kpi={k} />,
        },
        ...(showRisk
          ? [
              {
                id: "risk",
                header: t`Risk`,
                width: "8.5rem",
                skeletonWidth: "5rem",
                cell: (k: Kpi) => <KpiRiskMark kpi={k} />,
              },
            ]
          : []),
        ...(hasActions && !editing
          ? [
              {
                id: "actions",
                header: t`Actions`,
                headerHidden: true,
                align: "end" as const,
                width: "3.75rem",
                skeletonWidth: "2rem",
                cell: actions,
              },
            ]
          : []),
      ]}
      renderCard={(k) =>
        editing ? (
          <KpiCard
            kpi={k}
            showRisk={showRisk}
            weightSlot={k.monitoring ? undefined : editing.input(k, "card")}
          />
        ) : (
          <KpiCard
            kpi={k}
            showRisk={showRisk}
            actions={actions(k)}
            checkinAction={
              canCheckin(k) ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="pointer-coarse:h-11"
                  aria-label={checkinLabel(k.name)}
                  onClick={() => openCheckin(k)}
                >
                  <ClipboardCheckIcon aria-hidden="true" data-icon="inline-start" />
                  {t`Record actual`}
                </Button>
              ) : null
            }
          />
        )
      }
      empty={<EmptyState kind="no-data" title={t`No KPIs yet`} action={addLink} />}
    />
  );

  return (
    <>
      <section aria-labelledby="kpis-heading" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <h2 id="kpis-heading" className="font-heading text-lg font-semibold">
              <Trans>KPIs</Trans>
            </h2>
            <ReadingGuide
              topics={["achievement", "risk", "time-elapsed"]}
              year={year}
              elapsedPercent={year > currentYear() ? null : yearElapsedPercent(year)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {canWeights && scored.length > 1 && !editingWeights ? (
              <Button
                ref={setWeightsRef}
                variant="outline"
                className="pointer-coarse:h-11"
                onClick={() => setEditingWeights(true)}
              >
                <ScaleIcon aria-hidden="true" data-icon="inline-start" />
                {t`Set weights`}
              </Button>
            ) : null}
            {addLink}
          </div>
        </div>
        {editingWeights && canWeights ? (
          <WeightEditing objective={objective} kpis={scored} onDone={stopEditingWeights}>
            {(editing) => (
              <form {...editing.formProps} className="grid gap-4">
                {editing.alert}
                {kpiTable(editing)}
                {editing.bar}
              </form>
            )}
          </WeightEditing>
        ) : (
          kpiTable(null)
        )}
        {preview && !editingWeights && kpis.length > KPI_PREVIEW ? (
          <ViewAllKpis total={kpis.length} />
        ) : null}
      </section>
      {shown.length > 0 ? (
        <KpiTasks
          kpis={shown}
          canAdd={canEdit}
          onAddTask={(k) => taskOverlay.open(k.id)}
          footer={preview && kpis.length > KPI_PREVIEW ? <ViewAllKpis total={kpis.length} /> : null}
        />
      ) : null}
      {actualMounted ? (
        <Suspense fallback={null}>
          <ActualDialog open={actualOpen} onClose={actualOverlay.close} kpi={shownActual} />
        </Suspense>
      ) : null}
      {checkinMounted ? (
        <Suspense fallback={null}>
          <CheckinDialog
            open={checkinOpen}
            onClose={checkin.close}
            kpiId={checkinKpi?.id ?? checkin.kpiId}
          />
        </Suspense>
      ) : null}
      {taskMounted && shownTask ? (
        <Suspense fallback={null}>
          <CreateTaskDialog
            parent={{
              kind: "kpi",
              id: shownTask.id,
              name: shownTask.name,
              divisionId: shownTask.division_id,
              reviewRequired: objective.review_required,
            }}
            open={taskOpen}
            onClose={taskOverlay.close}
          />
        </Suspense>
      ) : null}
      {deleteMounted && toDelete ? (
        <Suspense fallback={null}>
          <DeleteDialog
            key={toDelete.seq}
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t`Delete KPI “${deleteName}”?`}
            description={t`The remaining weights are split evenly. This can’t be undone.`}
            confirmLabel={t`Delete KPI`}
            onConfirm={async () => {
              await del.remove(toDelete.kpi);
              toast.add({ type: "success", title: t`KPI deleted` });
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}

function ViewAllKpis({ total }: { total: number }) {
  const { t } = useLingui();
  return (
    <Link
      from="/objectives/$objectiveId/"
      to="."
      search={(prev) => ({ ...prev, kpis: "all" as const })}
      resetScroll={false}
      className={viewAllLinkClass}
    >
      <ViewAllLabel>{t`View all KPIs (${total})`}</ViewAllLabel>
    </Link>
  );
}

function WeightEditing({
  objective,
  kpis,
  onDone,
  children,
}: {
  objective: ObjectiveDetail;
  kpis: readonly Kpi[];
  onDone: () => void;
  children: (editing: WeightEditorParts) => ReactNode;
}) {
  return children(useWeightEditor({ objective, kpis, onDone }));
}
