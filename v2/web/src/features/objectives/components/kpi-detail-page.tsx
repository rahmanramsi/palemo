// KPI detail `/kpis/$kpiId` (PLAN §4 "Detail KPI", R6; contract-web.md §C) on the shared
// DetailPage: header (risk, Monitoring, check-in state; "Add check-in" / "Update actual" / "Edit KPI"
// by permission, More: delete), key facts (achievement raw, actual, target, starting value,
// direction, frequency, aggregation, actual source, PIC, weight), main: definition, chart (lazy,
// reserved height) + period table (add/edit/delete check-ins with If-Match through the shared
// dialog), tasks under the KPI, linked knowledge (KnowledgeLinksSection, owner A; the PIC may link
// too: `can_link_knowledge`), activity (GET /kpis/{id}/activity, loaded when it scrolls near).
// Breadcrumb: area › division › objective; nav area = the division area (like objective detail),
// or My work for the PIC who opened it from there (JR4-04).
// Overlays (UX §8.2): `checkin=new|edit` (+ `period`), `task=new`, `actual=edit` (manual KPIs).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useLocation, useNavigate } from "@tanstack/react-router";
import {
  CalendarCheckIcon,
  ClipboardCheckIcon,
  GaugeIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { Fragment, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";

import { useGetObjective } from "@/api/generated/endpoints/objectives/objectives";
import type { Kpi } from "@/api/generated/model/kpi";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { usePreviousNavArea, useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { RecordActivitySlot } from "@/features/audit/record-activity-slot";
import { KnowledgeLinksSection } from "@/features/knowledge/links/knowledge-links-section";
import { useCheckinOverlay } from "@/features/objectives/checkins";
import {
  KpiAchievement,
  KpiBaselineValue,
  KpiCheckinState,
  KpiLastCheckinTrend,
  KpiPic,
  KpiTargetValue,
  KpiValue,
  KpiWeight,
  MonitoringBadge,
} from "@/features/objectives/components/kpi-cells";
import { KpiPeriodsTable } from "@/features/objectives/components/kpi-periods-table";
import { TaskList } from "@/features/objectives/components/kpi-tasks";
import { RiskHelp } from "@/features/objectives/components/risk-help";
import { useDivisionArea } from "@/features/objectives/division-area";
import {
  actualSourceV2Labels,
  aggregationLabels,
  directionLabels,
  frequencyLabels,
} from "@/features/objectives/labels";
import { useDeleteKpi } from "@/features/objectives/mutations";
import { useKpi, useKpiTasks } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailPage, DetailSection, type DetailCrumb } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { RiskStatusBadge } from "@/shared/display/status-badge";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const KpiChart = lazyWithRetry(() => import("@/features/objectives/components/kpi-chart"));
const CheckinDialog = lazyWithRetry(
  () => import("@/features/objectives/components/checkin-dialog"),
);
const ActualDialog = lazyWithRetry(() => import("@/features/objectives/components/actual-dialog"));
const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));

const routeApi = getRouteApi("/_app/kpis/$kpiId");

/**
 * `#link-knowledge` ("Link knowledge" in a KPI card's menu, objective detail): the knowledge section
 * opens its picker and scrolls into view once the sections above it have settled
 * (KnowledgeLinksSection `autoOpen`). The hash is dropped afterwards (replace), so a reload or Back
 * does not open the picker again.
 */
const LINK_KNOWLEDGE_HASH = "link-knowledge";
const KNOWLEDGE_HEADING_ID = "kpi-knowledge-heading";

function useLinkKnowledgeHash(kpiId: string) {
  const requested = useLocation({ select: (l) => l.hash === LINK_KNOWLEDGE_HASH });
  const navigate = useNavigate();
  // The section sits below the tasks and (on phones) the activity: it opens once their first pages
  // have arrived, so nothing above it grows after it scrolled into view (BB-1); at most after 3 s.
  const tasks = useKpiTasks(kpiId, requested);
  const [activityReady, setActivityReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!requested) return;
    const timer = window.setTimeout(() => setTimedOut(true), 3000);
    return () => window.clearTimeout(timer);
  }, [requested]);
  const onAutoOpened = useCallback(() => {
    void navigate({
      to: "/kpis/$kpiId",
      params: { kpiId },
      search: true,
      hash: "",
      replace: true,
      resetScroll: false,
    });
  }, [kpiId, navigate]);
  const onActivityReady = useCallback(() => setActivityReady(true), []);
  return {
    requested,
    autoOpen: requested && ((!tasks.isPending && activityReady) || timedOut),
    onAutoOpened,
    onActivityReady,
  };
}

/** Height reserved for the lazy chart (kpi-chart.tsx HEIGHT): no layout shift when it loads. */
const KPI_CHART_HEIGHT = "h-60";

/** Area › division › objective (hierarchy, D-19); without the objective (not readable) area only. */
function useKpiCrumbs(objective: ObjectiveDetail | undefined): DetailCrumb[] {
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const area = { label: i18n._(divisionArea.label), link: { to: divisionArea.to } };
  if (!objective) return [area];
  const year = objective.year !== currentYear() ? objective.year : undefined;
  const search = { division: objective.division_id, ...(year ? { year } : {}) };
  const crumbs: DetailCrumb[] = [
    { label: objective.division_name, link: { to: "/division", search } },
    {
      label: objective.name,
      link: { to: "/objectives/$objectiveId", params: { objectiveId: objective.id } },
    },
  ];
  return divisionArea.parent ? [area, ...crumbs] : crumbs;
}

function KpiView({
  kpi,
  objective,
  navArea,
}: {
  kpi: Kpi;
  objective: ObjectiveDetail | undefined;
  navArea: string;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const navigate = useNavigate();
  const crumbs = useKpiCrumbs(objective);
  const linkKnowledge = useLinkKnowledgeHash(kpi.id);
  const perms = kpi.permissions;
  const checkins = kpi.actual_source_v2 === "checkins";
  const canCheckin = perms?.can_checkin === true;
  const canActual = perms?.can_update_actual === true && kpi.actual_source_v2 === "manual";
  const canEdit = perms?.can_edit === true;
  const canDelete = perms?.can_delete === true;
  const canAddTask = objective?.permissions?.can_manage_kpis === true;
  const pastYear = objective ? objective.year < currentYear() : false;

  const checkin = useCheckinOverlay();
  const checkinOpen = checkin.checkin === "new" || checkin.checkin === "edit";
  const checkinMounted = useMountAfterFirstOpen(checkinOpen && canCheckin);
  const [checkinMode, setCheckinMode] = useState<"new" | "edit">("new");
  const mode =
    checkin.checkin === "edit" ? "edit" : checkin.checkin === "new" ? "new" : checkinMode;
  if (checkinOpen && mode !== checkinMode) setCheckinMode(mode);
  const openCheckin = (m: "new" | "edit", period?: string) =>
    checkin.open({ checkin: m, ...(period ? { period } : {}) });

  const actualOverlay = useOverlayParam("actual");
  const actualOpen = canActual && actualOverlay.value === "edit";
  const actualMounted = useMountAfterFirstOpen(actualOpen);
  const taskOverlay = useOverlayParam("task");
  const taskOpen = canAddTask && taskOverlay.value === "new";
  const taskMounted = useMountAfterFirstOpen(taskOpen);

  const del = useDeleteKpi(kpi.objective_id);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);
  const name = kpi.name;

  const editAction: DetailAction = {
    id: "edit",
    label: t`Edit KPI`,
    icon: PencilIcon,
    onSelect: () =>
      void navigate({
        to: "/objectives/$objectiveId/kpis/$kpiId/edit",
        params: { objectiveId: kpi.objective_id, kpiId: kpi.id },
      }),
  };
  // One filled primary (D-1): check-in for check-in KPIs, else update actual, else edit.
  const primary: "checkin" | "actual" | "edit" | null = canCheckin
    ? "checkin"
    : canActual
      ? "actual"
      : canEdit
        ? "edit"
        : null;
  const more: DetailAction[] = [
    ...(canEdit && primary !== "edit" ? [editAction] : []),
    ...(canDelete
      ? [
          {
            id: "delete",
            label: t`Delete KPI`,
            icon: Trash2Icon,
            destructive: true,
            disabledReason: kpi.tasks_total > 0 ? t`Delete or move its tasks first.` : undefined,
            onSelect: () => setDeleteOpen(true),
          } satisfies DetailAction,
        ]
      : []),
  ];

  const primaryAction =
    primary === "checkin" ? (
      <Button className="pointer-coarse:h-11" onClick={() => openCheckin("new")}>
        <ClipboardCheckIcon aria-hidden="true" data-icon="inline-start" />
        {t`Add check-in`}
      </Button>
    ) : primary === "actual" ? (
      <Button className="pointer-coarse:h-11" onClick={() => actualOverlay.open("edit")}>
        <GaugeIcon aria-hidden="true" data-icon="inline-start" />
        {t`Update actual`}
      </Button>
    ) : primary === "edit" ? (
      <Button className="pointer-coarse:h-11" onClick={editAction.onSelect}>
        <PencilIcon aria-hidden="true" data-icon="inline-start" />
        {t`Edit KPI`}
      </Button>
    ) : null;

  // The latest PERIOD that has a check-in (`last_checkin_period`, JR4-02), not the date it was
  // entered (that is the tooltip, and per period in the table's "Recorded by").
  // The trend compares the last two check-ins, so it sits here, not under the cumulative Actual
  // (BR5-01); the entry date is visible text on this detail screen (BR5-02).
  const lastCheckin = <KpiLastCheckinTrend kpi={kpi} empty={t`None`} showEntered />;
  // Without any check-in the chart would be empty axes: the table alone shows the periods.
  const hasCheckins = (kpi.periods ?? []).some((p) => p.checkin !== null);
  const details: { label: string; value: ReactNode }[] = [
    { label: t`Starting value`, value: <KpiBaselineValue kpi={kpi} /> },
    { label: t`Direction`, value: i18n._(directionLabels[kpi.direction]) },
    { label: t`Actual source`, value: i18n._(actualSourceV2Labels[kpi.actual_source_v2]) },
    ...(checkins
      ? [
          { label: t`Check-in frequency`, value: i18n._(frequencyLabels[kpi.frequency]) },
          { label: t`Actual from check-ins`, value: i18n._(aggregationLabels[kpi.aggregation]) },
        ]
      : []),
    // Weight is a key fact for other KPIs; a monitoring KPI has none.
    ...(checkins && !kpi.monitoring ? [{ label: t`Weight`, value: <KpiWeight kpi={kpi} /> }] : []),
  ];

  return (
    <DetailPage
      title={name}
      module={t`KPIs`}
      recordId={kpi.id}
      crumbs={crumbs}
      navArea={navArea}
      metaLinesOnPhone={2}
      status={
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {kpi.monitoring ? (
            <MonitoringBadge />
          ) : (
            <span className="inline-flex items-center gap-1">
              <RiskStatusBadge status={kpi.risk_status} />
              <RiskHelp />
            </span>
          )}
          <KpiCheckinState kpi={kpi} />
        </span>
      }
      meta={
        objective ? (
          <span className="font-numeric tabular-nums">
            {`${objective.division_name} · ${objective.year}`}
          </span>
        ) : null
      }
      primaryAction={primaryAction}
      overflowActions={more}
      banner={
        pastYear && !canEdit && !canCheckin ? (
          <DetailBanner icon={CalendarCheckIcon}>{t`Closed year · View only`}</DetailBanner>
        ) : null
      }
      // At most 5 key facts (D-2); the other attributes are in the "Details" card of the aside.
      facts={[
        {
          // Raw KPI achievement (may exceed 120%); a monitoring KPI is not scored.
          label: t`Achievement`,
          value: kpi.monitoring ? (
            <span className="text-muted-foreground">{t`Not scored`}</span>
          ) : (
            <KpiAchievement kpi={kpi} />
          ),
        },
        {
          label: t`Actual`,
          value: <KpiValue kpi={kpi} value={kpi.actual} />,
        },
        { label: t`Target`, value: <KpiTargetValue kpi={kpi} /> },
        { label: t`Person in charge`, value: <KpiPic kpi={kpi} /> },
        checkins
          ? { label: t`Last check-in`, value: lastCheckin }
          : !kpi.monitoring && { label: t`Weight`, value: <KpiWeight kpi={kpi} /> },
      ]}
      main={
        <>
          {kpi.definition ? (
            <DetailSection id="kpi-definition-heading" title={t`Definition`}>
              <p className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line">
                {kpi.definition}
              </p>
            </DetailSection>
          ) : null}
          {checkins ? (
            <DetailSection
              id="kpi-periods-heading"
              title={t`Periods`}
              // "Add check-in" is the header's primary action; the rows edit their own period.
            >
              {hasCheckins ? (
                <div className={`${KPI_CHART_HEIGHT} min-w-0`}>
                  <Suspense fallback={null}>
                    <KpiChart kpi={kpi} />
                  </Suspense>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t`No check-ins`}</p>
              )}
              <KpiPeriodsTable
                kpi={kpi}
                canCheckin={canCheckin}
                onCheckin={(m, period) => openCheckin(m, period)}
              />
            </DetailSection>
          ) : null}
          <DetailSection
            id="kpi-tasks-heading"
            title={t`Tasks`}
            action={
              canAddTask ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="pointer-coarse:h-11"
                  onClick={() => taskOverlay.open("new")}
                >
                  <PlusIcon aria-hidden="true" data-icon="inline-start" />
                  {t`Create task`}
                </Button>
              ) : null
            }
          >
            <TaskList kpi={kpi} />
          </DetailSection>
        </>
      }
      activity={
        <RecordActivitySlot
          type="kpi"
          id={kpi.id}
          version={kpi.version}
          eager={linkKnowledge.requested}
          onFirstPage={linkKnowledge.onActivityReady}
        />
      }
      aside={
        <>
          <DetailSection id="kpi-details-heading" title={t`Details`} card>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              {details.map((d) => (
                <Fragment key={d.label}>
                  <dt className="text-muted-foreground">{d.label}</dt>
                  <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{d.value}</dd>
                </Fragment>
              ))}
            </dl>
          </DetailSection>
          <KnowledgeLinksSection
            targetType="kpi"
            targetId={kpi.id}
            links={kpi.knowledge_links ?? []}
            canLink={perms?.can_link_knowledge === true}
            divisionId={kpi.division_id}
            card
            headingId={KNOWLEDGE_HEADING_ID}
            autoOpen={linkKnowledge.autoOpen}
            onAutoOpened={linkKnowledge.onAutoOpened}
          />
        </>
      }
    >
      {checkinMounted ? (
        <Suspense fallback={null}>
          <CheckinDialog
            open={checkinOpen && canCheckin}
            onClose={checkin.close}
            kpiId={kpi.id}
            periodStart={checkin.period}
            mode={checkinMode}
          />
        </Suspense>
      ) : null}
      {actualMounted ? (
        <Suspense fallback={null}>
          <ActualDialog open={actualOpen} onClose={actualOverlay.close} kpi={kpi} />
        </Suspense>
      ) : null}
      {taskMounted ? (
        <Suspense fallback={null}>
          <CreateTaskDialog
            parent={{ kind: "kpi", id: kpi.id, name: kpi.name, divisionId: kpi.division_id }}
            open={taskOpen}
            onClose={taskOverlay.close}
          />
        </Suspense>
      ) : null}
      {deleteMounted ? (
        <Suspense fallback={null}>
          <DeleteDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t`Delete KPI “${name}”?`}
            description={t`The remaining weights are split evenly. This can’t be undone.`}
            confirmLabel={t`Delete KPI`}
            onConfirm={async () => {
              await del.remove(kpi);
              toast.add({ type: "success", title: t`KPI deleted` });
              void navigate({
                to: "/objectives/$objectiveId",
                params: { objectiveId: kpi.objective_id },
              });
            }}
          />
        </Suspense>
      ) : null}
    </DetailPage>
  );
}

export function KpiDetailPage() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const area = useDivisionArea();
  const areaName = i18n._(area.label);
  const { kpiId } = routeApi.useParams();
  const query = useKpi(kpiId);
  // The owning nav entry is the division area (F-r3-051), except for the PIC who opened their KPI
  // from My work: they stay in My work, like an assignee opening a task from there (F-r7-044,
  // JR4-04). While the KPI loads the My work area is kept, so the active item never jumps.
  const { me } = useSession();
  const cameFromMyWork = usePreviousNavArea() === "/my-work";
  const navArea =
    cameFromMyWork && (!query.data || (me !== null && query.data.pic_id === me.user.id))
      ? "/my-work"
      : area.to;
  useSetOwnedNavArea(navArea);
  const objectiveId = query.data?.objective_id;
  // Division and objective names (breadcrumb). A PIC may read the KPI
  // without reading its objective: the page then shows the KPI without them.
  const objective = useGetObjective(objectiveId ?? "", {
    query: { enabled: Boolean(objectiveId), retry: false },
  });
  const objectiveSettled = !objectiveId || objective.data !== undefined || objective.isError;
  if (query.data && objectiveSettled)
    return <KpiView kpi={query.data} objective={objective.data} navArea={navArea} />;
  return (
    <DetailFallback
      actions="row"
      metaLinesOnPhone={2}
      query={query}
      validId={isRecordId(kpiId)}
      objectName={t`KPI`}
      errorTitle={t`KPI couldn’t be loaded`}
      unavailable={{
        title: t`KPI not available`,
        list: { label: t`Go to ${areaName}`, link: { to: area.to } },
      }}
    />
  );
}
