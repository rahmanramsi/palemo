import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Suspense, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { toast } from "@/components/ui/toast-manager";
import { useCheckinOverlay } from "@/features/objectives/checkins";
import {
  GoalActionsContext,
  type ActivityTarget,
  type GoalActions,
  type RemovableKpi,
  type RemovableObjective,
} from "@/features/objectives/goals/goal-actions-context";
import { parseGoalStack } from "@/features/objectives/goals/goal-ref";
import { useDeleteKpi, useDeleteObjective } from "@/features/objectives/mutations";
import { fetchLatestKpi, useObjective } from "@/features/objectives/queries";
import { LoadingStatus } from "@/shared/async/skeletons";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ObjectiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/objective-dialog"),
);
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));
const CheckinDialog = lazyWithRetry(
  () => import("@/features/objectives/components/checkin-dialog"),
);
const PeopleSheet = lazyWithRetry(() => import("@/features/objectives/components/people-sheet"));
const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

function useLast<T>(value: T | undefined): T | undefined {
  const [last, setLast] = useState(value);
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}

function PeopleOf({
  objectiveId,
  open,
  onClose,
}: {
  objectiveId: string;
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const objective = useObjective(objectiveId).data;
  return objective ? (
    <PeopleSheet
      open={open}
      onClose={onClose}
      objective={objective}
      canEdit={objective.permissions?.can_manage_people === true}
    />
  ) : null;
}

function DeleteObjective({
  objective,
  open,
  onOpenChange,
  onDeleted,
}: {
  objective: RemovableObjective;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: ((objectiveId: string) => void) | undefined;
}) {
  const { t } = useLingui();
  const del = useDeleteObjective();
  const { name } = objective;
  const kpiCount = objective.kpis.length;
  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t`Delete objective “${name}”?`}
      description={
        kpiCount > 0
          ? plural(kpiCount, { one: "Still has # KPI", other: "Still has # KPIs" })
          : t`Can’t be undone`
      }
      confirmLabel={t`Delete objective`}
      onConfirm={async () => {
        await del.remove(objective);
        toast.add({ type: "success", title: t`Objective deleted` });
        onDeleted?.(objective.id);
      }}
    />
  );
}

function DeleteKpi({
  kpi,
  open,
  onOpenChange,
  onDeleted,
}: {
  kpi: RemovableKpi;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: ((kpiId: string) => void) | undefined;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const del = useDeleteKpi(kpi.objectiveId);
  const { name } = kpi;
  return (
    <DeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t`Delete KPI “${name}”?`}
      description={t`Weights are split evenly across the other KPIs. This can’t be undone.`}
      confirmLabel={t`Delete KPI`}
      onConfirm={async () => {
        await del.remove(await fetchLatestKpi(queryClient, kpi.id));
        toast.add({ type: "success", title: t`KPI deleted` });
        onDeleted?.(kpi.id);
        del.forget(kpi.id);
      }}
    />
  );
}

type Asked<T> = { target: T; seq: number };

function useAsked<T>() {
  const [asked, setAsked] = useState<Asked<T> | null>(null);
  const [open, setOpen] = useState(false);
  return {
    asked,
    open,
    setOpen,
    ask: (target: T) => {
      setAsked((before) => ({ target, seq: (before?.seq ?? 0) + 1 }));
      setOpen(true);
    },
  };
}

function useWeightsEditedHere(pageObjectiveId: string | undefined) {
  const show = useSearch({ strict: false, select: (search) => search.show });
  const [edited, setEdited] = useState<{ id: string; seen: boolean } | null>(null);
  const top = parseGoalStack(show).at(-1);
  const visible =
    edited !== null && (top ? top.kind === "objective" && top.id : pageObjectiveId) === edited.id;
  if (edited && visible && !edited.seen) setEdited({ ...edited, seen: true });
  if (edited && edited.seen && !visible) setEdited(null);
  return {
    weightsFor: visible ? edited.id : null,
    editWeights: (id: string | null) => setEdited(id === null ? null : { id, seen: false }),
  };
}

export function GoalActionsProvider({
  year,
  divisionId,
  objectiveId,
  canCreate = false,
  onCreated,
  onDeleted,
  children,
}: {
  year: number;
  divisionId: string | null;
  objectiveId?: string;
  canCreate?: boolean;
  onCreated?: (objective: ObjectiveDetail) => void;
  onDeleted?: (id: string) => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const creating = useOverlayParam("new");
  const editing = useOverlayParam("edit");
  const people = useOverlayParam("people");
  const about = useOverlayParam("about");
  const mission = useOverlayParam("editMission");
  const checkin = useCheckinOverlay();
  const [createIn, setCreateIn] = useState<{
    divisionId: string;
    missionId?: string | undefined;
  }>();
  const { weightsFor, editWeights } = useWeightsEditedHere(objectiveId);
  const objectiveToDelete = useAsked<RemovableObjective>();
  const kpiToDelete = useAsked<RemovableKpi>();
  const activity = useAsked<ActivityTarget>();

  const ownRecord = (value: string | undefined, word: string) =>
    value === word ? objectiveId : value;
  const createDivisionId = createIn?.divisionId ?? divisionId ?? undefined;
  const createOpen = creating.value === "objective" && canCreate && createDivisionId !== undefined;
  const createMounted = useMountAfterFirstOpen(createOpen);
  const editId = ownRecord(editing.value, "objective");
  const editMounted = useMountAfterFirstOpen(editId !== undefined);
  const shownEditId = useLast(editId);
  const peopleId = ownRecord(people.value, "edit");
  const peopleMounted = useMountAfterFirstOpen(peopleId !== undefined);
  const shownPeopleId = useLast(peopleId);
  const checkinOpen = checkin.checkin !== undefined && checkin.kpiId !== undefined;
  const checkinMounted = useMountAfterFirstOpen(checkinOpen);
  const checkinMode = useLast(checkinOpen ? checkin.checkin : undefined);
  const checkinKpi = useLast(checkinOpen ? checkin.kpiId : undefined);

  const current: GoalActions = {
    addObjective: (target) => {
      setCreateIn(target);
      creating.open("objective");
    },
    editObjective: (id) => editing.open(id === objectiveId ? "objective" : id),
    managePeople: (id) => people.open(id === objectiveId ? "edit" : id),
    deleteObjective: objectiveToDelete.ask,
    addMission: () => about.open("mission"),
    editMission: (id) => mission.open(id),
    deleteKpi: kpiToDelete.ask,
    recordActual: (id) => checkin.open({ kpi: id, checkin: "new" }),
    openActivity: activity.ask,
    weightsFor,
    editWeights,
  };
  const actions = useStableActions(current);

  const created = (objective: ObjectiveDetail) => {
    creating.close({ force: true });
    onCreated?.(objective);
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

  return (
    <GoalActionsContext value={actions}>
      {children}
      <Suspense fallback={null}>
        {createMounted ? (
          <ObjectiveDialog
            open={createOpen}
            onClose={creating.close}
            divisionId={createDivisionId}
            year={year}
            missionId={createIn?.missionId}
            onCreated={created}
          />
        ) : null}
        {editMounted && shownEditId ? (
          <ObjectiveDialog
            open={editId !== undefined}
            onClose={editing.close}
            objectiveId={shownEditId}
            year={year}
          />
        ) : null}
        {peopleMounted && shownPeopleId ? (
          <PeopleOf
            objectiveId={shownPeopleId}
            open={peopleId !== undefined}
            onClose={people.close}
          />
        ) : null}
        {checkinMounted && checkinKpi ? (
          <CheckinDialog
            open={checkinOpen}
            onClose={checkin.close}
            kpiId={checkinKpi}
            periodStart={checkin.period}
            mode={checkinMode === "edit" ? "edit" : "new"}
          />
        ) : null}
        {objectiveToDelete.asked ? (
          <DeleteObjective
            key={`objective-${objectiveToDelete.asked.seq}`}
            objective={objectiveToDelete.asked.target}
            open={objectiveToDelete.open}
            onOpenChange={objectiveToDelete.setOpen}
            onDeleted={onDeleted}
          />
        ) : null}
        {kpiToDelete.asked ? (
          <DeleteKpi
            key={`kpi-${kpiToDelete.asked.seq}`}
            kpi={kpiToDelete.asked.target}
            open={kpiToDelete.open}
            onOpenChange={kpiToDelete.setOpen}
            onDeleted={onDeleted}
          />
        ) : null}
      </Suspense>
      {activity.asked ? (
        <PanelSheet
          open={activity.open}
          onClose={() => activity.setOpen(false)}
          title={t`Activity`}
          description={activity.asked.target.name}
        >
          <Suspense fallback={<LoadingStatus />}>
            <RecordActivity
              key={activity.asked.target.id}
              type={activity.asked.target.type}
              id={activity.asked.target.id}
              version={activity.asked.target.version}
            />
          </Suspense>
        </PanelSheet>
      ) : null}
    </GoalActionsContext>
  );
}

function useStableActions(current: GoalActions): GoalActions {
  const { weightsFor } = current;
  const latestRef = useRef(current);
  useLayoutEffect(() => {
    latestRef.current = current;
  });
  return useMemo(
    () => ({
      addObjective: (target) => latestRef.current.addObjective(target),
      editObjective: (id) => latestRef.current.editObjective(id),
      managePeople: (id) => latestRef.current.managePeople(id),
      deleteObjective: (objective) => latestRef.current.deleteObjective(objective),
      addMission: () => latestRef.current.addMission(),
      editMission: (id) => latestRef.current.editMission(id),
      deleteKpi: (kpi) => latestRef.current.deleteKpi(kpi),
      recordActual: (id) => latestRef.current.recordActual(id),
      openActivity: (target) => latestRef.current.openActivity(target),
      weightsFor,
      editWeights: (id) => latestRef.current.editWeights(id),
    }),
    [weightsFor],
  );
}
