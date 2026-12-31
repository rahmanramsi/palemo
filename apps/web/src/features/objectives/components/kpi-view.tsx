import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import {
  CalendarCheckIcon,
  ClipboardCheckIcon,
  HistoryIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";

import { useGetObjective } from "@/api/generated/endpoints/objectives/objectives";
import type { Kpi } from "@/api/generated/model/kpi";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import {
  isKpiLate,
  KpiBaselineValue,
  KpiCheckinState,
  KpiLastCheckinTrend,
  KpiWeight,
} from "@/features/objectives/components/kpi-cells";
import { percentValueText } from "@/features/objectives/percent-value";
import { countsUpToTarget } from "@/features/objectives/counts-up";
import { KpiPeriodsTable } from "@/features/objectives/components/kpi-periods-table";
import { kpiHasTasks, TaskList } from "@/features/objectives/components/kpi-tasks";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { GoalLink } from "@/features/objectives/goals/goal-link";
import { useGoalReturnState } from "@/features/objectives/goals/goal-return";
import type { ActualMode, KpiPanels } from "@/features/objectives/kpi-panels";
import {
  actualSourceLabels,
  aggregationLabels,
  directionLabels,
  frequencyLabels,
} from "@/features/objectives/labels";
import { useDeleteKpi } from "@/features/objectives/mutations";
import { currentYear } from "@/features/objectives/year";
import { ClampedText } from "@/shared/display/clamped-text";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { orderedPics } from "@/shared/display/pic-avatars";
import { PersonTime } from "@/shared/display/person-time";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { initialsOf } from "@/shared/lib/initials";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";
import { ReaderTitle } from "@/shared/list-reader/reader-parts";
import { PanelSheet } from "@/shared/overlays/panel-sheet";
import { useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";

const KpiChart = lazyWithRetry(() => import("@/features/objectives/components/kpi-chart"));
const CheckinDialog = lazyWithRetry(
  () => import("@/features/objectives/components/checkin-dialog"),
);
const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));
const RecordActivity = lazyWithRetry(() => import("@/features/audit/components/record-activity"));

const chartHeightClass = "h-52";

export interface KpiObjective {
  id: string;
  name: string;
  year: number;
  division_name?: string | undefined;
}

export function useKpiObjective(
  objectiveId: string | undefined,
  known?: KpiObjective,
): { objective: KpiObjective | undefined; settled: boolean } {
  const query = useGetObjective(objectiveId ?? "", {
    query: { enabled: Boolean(objectiveId), retry: false },
  });
  const knownHere = known?.id === objectiveId ? known : undefined;
  return {
    objective: query.data ?? knownHere,
    settled: !objectiveId || query.data !== undefined || query.isError,
  };
}

export function kpiActualFacts(kpi: Kpi): { achievement: boolean; actual: boolean } {
  const measured = kpi.actual !== null;
  return {
    achievement: !kpi.monitoring,
    actual: measured || (kpi.monitoring && kpi.actual_source !== "checkins"),
  };
}

function useAmountText(kpi: Kpi) {
  const format = useFormat();
  const unit = kpi.unit.trim();
  return (value: number, withUnit: boolean) => {
    if (unit === "%") return percentValueText(format, value);
    return withUnit && unit ? `${format.number(value)} ${unit}` : format.number(value);
  };
}

function ActualAgainstTarget({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const amount = useAmountText(kpi);
  if (kpi.actual === null) return kpiActualFacts(kpi).actual ? <span>–</span> : null;
  const label = kpi.actual_source === "checkins" ? t`Actual to date` : t`Actual`;
  const actual = amount(kpi.actual, kpi.target_value === null);
  const target = kpi.target_value === null ? null : amount(kpi.target_value, true);
  return (
    <span className="min-w-0 text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
      <span className="sr-only">{label}: </span>
      {target === null ? (
        actual
      ) : countsUpToTarget(kpi) ? (
        <Trans>
          {actual} of {target}
        </Trans>
      ) : (
        <Trans>
          {actual}, target {target}
        </Trans>
      )}
    </span>
  );
}

function TargetAmount({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const amount = useAmountText(kpi);
  return (
    <span className="min-w-0 [overflow-wrap:anywhere]">
      {kpi.target_value === null ? t`None` : amount(kpi.target_value, true)}
    </span>
  );
}

function Score({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const format = useFormat();
  const name = kpi.name;
  const late = isKpiLate(kpi);
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
      <span className="flex min-w-0 items-center gap-1">
        <strong
          className={cn(
            "font-semibold tabular-nums [overflow-wrap:anywhere]",
            kpi.monitoring ? "text-base/8" : "text-[1.625rem]/8",
          )}
        >
          {kpi.monitoring ? (
            t`Monitoring only`
          ) : (
            <>
              <span className="sr-only">{t`Achievement`} </span>
              {kpi.achievement === null ? "–" : format.percent(kpi.achievement)}
            </>
          )}
        </strong>
        {kpi.monitoring ? null : (
          <ReadingGuide topics={late ? ["achievement", "late"] : ["achievement"]} />
        )}
      </span>
      {kpi.monitoring ? null : (
        <ProgressBar
          showValue={false}
          value={kpi.achievement ?? 0}
          label={t`Achievement of ${name}`}
          className="w-55 max-w-full min-w-20 flex-[0_1_13.75rem]"
        />
      )}
      <ActualAgainstTarget kpi={kpi} />
    </div>
  );
}

function People({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.pics.length === 0) return <span className="font-normal">{t`None`}</span>;
  return (
    <ul className="flex flex-wrap gap-x-3.5 gap-y-1">
      {orderedPics(kpi.pics).map((person) => (
        <li key={person.id} className="flex min-w-0 items-center gap-1.5 font-medium">
          <Avatar size="sm" aria-hidden="true">
            <AvatarFallback className="text-[0.625rem]! font-semibold text-foreground">
              {initialsOf(person.name)}
            </AvatarFallback>
          </Avatar>
          <bdi className="min-w-0 [overflow-wrap:anywhere]">{person.name}</bdi>
        </li>
      ))}
    </ul>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-0.5">
      <dt className="text-[0.8125rem]/5 text-muted-foreground">{label}</dt>
      <dd className="flex min-h-7 min-w-0 items-center font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

export function KpiSectionBlock({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 content-start gap-2">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 id={id} tabIndex={-1} className="font-sans text-sm font-semibold outline-none">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Details({
  kpi,
  objective,
  settled,
}: {
  kpi: Kpi;
  objective: KpiObjective | undefined;
  settled: boolean;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const division = objective?.division_name;
  const rows: { label: string; value: ReactNode }[] = [
    {
      label: t`Starting value`,
      value: (
        <span className="*:justify-items-start">
          <KpiBaselineValue kpi={kpi} />
        </span>
      ),
    },
    { label: t`Direction`, value: i18n._(directionLabels[kpi.direction]) },
    { label: t`Actual source`, value: i18n._(actualSourceLabels[kpi.actual_source]) },
    ...(kpi.actual_source === "checkins"
      ? [
          { label: t`Frequency`, value: i18n._(frequencyLabels[kpi.frequency]) },
          {
            label: t`Actual to date calculation`,
            value: i18n._(aggregationLabels[kpi.aggregation]),
          },
        ]
      : []),
    ...(division || !settled
      ? [{ label: t`Division`, value: division ?? <SkeletonText width="7rem" /> }]
      : []),
    { label: t`Created`, value: <PersonTime at={kpi.created_at} /> },
    ...(kpi.updated_at === kpi.created_at
      ? []
      : [{ label: t`Updated`, value: <PersonTime at={kpi.updated_at} /> }]),
  ];
  return (
    <dl className="grid grid-cols-[minmax(0,17rem)_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm @max-xl/reader:grid-cols-2">
      {rows.map(({ label, value }) => (
        <div key={label} className="col-span-full grid grid-cols-subgrid">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 [overflow-wrap:anywhere] tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function PeriodsPending() {
  return (
    <>
      <SkeletonBlock className={cn(chartHeightClass, "w-full rounded-lg")} />
      <SkeletonBlock className="h-60 w-full rounded-lg" />
      <LoadingStatus />
    </>
  );
}

function KpiDialogs({
  kpi,
  panels,
  deleteOpen,
  onDeleteOpenChange,
  onDeleted,
}: {
  kpi: Kpi;
  panels: KpiPanels;
  deleteOpen: boolean;
  onDeleteOpenChange: (open: boolean) => void;
  onDeleted: () => Promise<unknown>;
}) {
  const { t } = useLingui();
  const { actual, task, activity } = panels;
  const canRecord = kpi.permissions?.can_checkin === true;
  const actualOpen = actual.mode !== undefined && canRecord;
  const actualMounted = useMountAfterFirstOpen(actualOpen);
  const [shownMode, setShownMode] = useState<ActualMode>("new");
  if (actual.mode !== undefined && actual.mode !== shownMode) setShownMode(actual.mode);
  const taskOpen = task.isOpen && kpi.permissions?.can_create_tasks === true;
  const taskMounted = useMountAfterFirstOpen(taskOpen);
  const activityMounted = useMountAfterFirstOpen(activity.isOpen);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);
  const del = useDeleteKpi(kpi.objective_id);
  const name = kpi.name;
  return (
    <Suspense fallback={null}>
      {actualMounted ? (
        <CheckinDialog
          open={actualOpen}
          onClose={actual.close}
          kpiId={kpi.id}
          periodStart={actual.period}
          mode={shownMode}
        />
      ) : null}
      {taskMounted ? (
        <CreateTaskDialog
          parent={{ kind: "kpi", id: kpi.id, name, divisionId: kpi.division_id }}
          open={taskOpen}
          onClose={task.close}
        />
      ) : null}
      {activityMounted ? (
        <PanelSheet
          open={activity.isOpen}
          onClose={activity.close}
          title={t`Activity`}
          description={name}
        >
          <Suspense fallback={<LoadingStatus />}>
            <RecordActivity key={kpi.id} type="kpi" id={kpi.id} version={kpi.version} />
          </Suspense>
        </PanelSheet>
      ) : null}
      {deleteMounted ? (
        <DeleteDialog
          open={deleteOpen}
          onOpenChange={onDeleteOpenChange}
          title={t`Delete KPI “${name}”?`}
          description={t`Weights are split evenly across the other KPIs. This can’t be undone.`}
          confirmLabel={t`Delete KPI`}
          onConfirm={async () => {
            await del.remove(kpi);
            toast.add({ type: "success", title: t`KPI deleted` });
            void onDeleted().then(() => del.forget(kpi.id));
          }}
        />
      ) : null}
    </Suspense>
  );
}

export function KpiView({
  kpi,
  knownObjective,
  panels,
  recordIsPrimary = true,
  titled = true,
  onDeleted,
}: {
  kpi: Kpi;
  knownObjective?: KpiObjective | undefined;
  panels: KpiPanels;
  recordIsPrimary?: boolean;
  titled?: boolean;
  onDeleted?: (() => Promise<unknown>) | undefined;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const goalReturn = useGoalReturnState();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { objective, settled } = useKpiObjective(kpi.objective_id, knownObjective);
  const toObjective = {
    to: "/objectives/$objectiveId",
    params: { objectiveId: kpi.objective_id },
  } as const;

  const perms = kpi.permissions;
  const canRecord = perms?.can_checkin === true;
  const canEdit = perms?.can_edit === true;
  const canAddTask = perms?.can_create_tasks === true;
  const checkins = kpi.actual_source === "checkins";
  const year = objective?.year;
  const closed = year !== undefined && year < currentYear() && !canEdit && !canRecord;
  const late = isKpiLate(kpi);
  const due = kpi.needs_checkin || kpi.checkin_overdue;
  const hasActuals = kpi.periods?.some((p) => p.checkin !== null) ?? false;

  const actions: DetailAction[] = [
    ...(canEdit
      ? [
          {
            id: "edit",
            label: t`Edit KPI`,
            icon: PencilIcon,
            onSelect: () =>
              void navigate({
                to: "/objectives/$objectiveId/kpis/$kpiId/edit",
                params: { objectiveId: kpi.objective_id, kpiId: kpi.id },
                state: goalReturn,
              }),
          } satisfies DetailAction,
        ]
      : []),
    {
      id: "activity",
      label: t`Open activity`,
      icon: HistoryIcon,
      onSelect: panels.activity.open,
    },
    ...(perms?.can_delete === true
      ? [
          {
            id: "delete",
            label: t`Delete KPI`,
            icon: Trash2Icon,
            destructive: true,
            disabledReason: kpiHasTasks(kpi) ? t`Still has tasks` : undefined,
            onSelect: () => setDeleteOpen(true),
          } satisfies DetailAction,
        ]
      : []),
  ];

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <header className="grid min-w-0 grid-cols-1 gap-1">
        <div className="flex items-start gap-2">
          <p className="mt-1 line-clamp-2 min-w-0 flex-1 text-sm [overflow-wrap:anywhere] text-muted-foreground">
            {t`KPI`}
            {objective ? (
              <>
                {" · "}
                <GoalLink
                  target={{ kind: "objective", id: objective.id }}
                  className="text-foreground underline decoration-muted-foreground/60 pointer-fine:hover:decoration-foreground"
                >
                  {objective.name}
                </GoalLink>
              </>
            ) : null}
          </p>
          <span className="-my-1 -me-2 shrink-0">
            <DetailOverflowMenu actions={actions} variant="ghost" />
          </span>
        </div>
        {titled ? (
          <ClampedText lines={3}>
            <ReaderTitle dir="auto">{kpi.name}</ReaderTitle>
          </ClampedText>
        ) : null}
        {due || late || closed ? (
          <div className="flex flex-wrap gap-2 pt-1">
            <KpiCheckinState kpi={kpi} />
            {late ? <LateBadge /> : null}
            {closed ? (
              <StatusBadge icon={CalendarCheckIcon}>{t`Closed year · View only`}</StatusBadge>
            ) : null}
          </div>
        ) : null}
        <div className="pt-2.5">
          <Score kpi={kpi} />
        </div>
      </header>
      <dl className="flex flex-wrap gap-x-9 gap-y-3 text-sm">
        <Fact label={year === undefined ? t`Target` : t`Target ${year}`}>
          <TargetAmount kpi={kpi} />
        </Fact>
        {kpi.monitoring ? null : (
          <Fact label={t`Weight`}>
            <KpiWeight kpi={kpi} />
          </Fact>
        )}
        {checkins && kpi.last_checkin_period !== null ? (
          <Fact label={t`Last actual`}>
            <KpiLastCheckinTrend kpi={kpi} empty={t`None`} />
          </Fact>
        ) : null}
        <Fact label={t`Person in charge`}>
          <People kpi={kpi} />
        </Fact>
      </dl>
      {canRecord ? (
        <Button
          variant={recordIsPrimary ? "default" : "outline"}
          className="w-fit"
          onClick={() => panels.actual.open("new")}
        >
          <ClipboardCheckIcon aria-hidden="true" data-icon="inline-start" />
          {t`Record actual`}
        </Button>
      ) : null}
      {kpi.definition ? (
        <KpiSectionBlock id="kpi-definition-heading" title={t`Definition`}>
          <div className="max-w-[66ch] text-sm whitespace-pre-line">
            <ClampedText lines={4}>{kpi.definition}</ClampedText>
          </div>
        </KpiSectionBlock>
      ) : null}
      <KpiSectionBlock id="kpi-details-heading" title={t`Details`}>
        <Details kpi={kpi} objective={objective} settled={settled} />
      </KpiSectionBlock>
      {checkins ? (
        <KpiSectionBlock id="kpi-periods-heading" title={t`Periods`}>
          {kpi.periods === undefined ? (
            <PeriodsPending />
          ) : (
            <>
              {hasActuals ? (
                <div className={cn(chartHeightClass, "min-w-0")}>
                  <Suspense fallback={null}>
                    <KpiChart kpi={kpi} />
                  </Suspense>
                </div>
              ) : null}
              <KpiPeriodsTable kpi={kpi} canCheckin={canRecord} onCheckin={panels.actual.open} />
            </>
          )}
        </KpiSectionBlock>
      ) : null}
      {canAddTask || kpiHasTasks(kpi) ? (
        <KpiSectionBlock
          id="kpi-tasks-heading"
          title={t`Tasks`}
          action={
            canAddTask ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground pointer-coarse:h-11"
                onClick={panels.task.open}
              >
                <PlusIcon aria-hidden="true" data-icon="inline-start" />
                {t`Create task`}
              </Button>
            ) : null
          }
        >
          <TaskList kpi={kpi} />
        </KpiSectionBlock>
      ) : null}
      <KpiDialogs
        kpi={kpi}
        panels={panels}
        deleteOpen={deleteOpen}
        onDeleteOpenChange={setDeleteOpen}
        onDeleted={onDeleted ?? (() => navigate(toObjective))}
      />
    </div>
  );
}
