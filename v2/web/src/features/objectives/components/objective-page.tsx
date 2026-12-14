// Objective detail (J-V0, J-V0b, J-V5; UX §7.5, §18.9) on the shared DetailPage: header (risk,
// year and division, Edit + More: delete), past-year banner, key facts (achievement and its
// source, time elapsed, KPIs), main (description), full-width KPIs (weights, actuals, tasks), aside
// (members and reviewers). Actions follow `ObjectiveDetail.permissions` only, whatever the entry
// route (D-28): `?from=overview` is still accepted in the URL but changes nothing.
//
// KPIs: each KPI name links to its own page, KPI detail `/kpis/$kpiId` (R6: chart, period table and
// check-in history live there). Here each KPI shows its values, check-in state and "Add check-in"
// (`?kpi=<id>&checkin=new`); the edit route stays at `/objectives/$objectiveId/kpis/$kpiId/edit`.
// Achievement is the API's value (capped at 120% per KPI, measured scored KPIs only, R2) with its
// coverage "Measured n of m KPIs (weight x%)". Knowledge links: KnowledgeLinksSection (owner A).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Trans, useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon, CalendarCheckIcon, PencilIcon, Trash2Icon, UsersIcon } from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Mission } from "@/api/generated/model/mission";
import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { RecordActivitySlot } from "@/features/audit/record-activity-slot";
import { KnowledgeLinksSection } from "@/features/knowledge/links/knowledge-links-section";
import { KpiSection } from "@/features/objectives/components/kpi-section";
import { CoverageText } from "@/features/objectives/components/objective-cells";
import { ReadOnlyPeople } from "@/features/objectives/components/people-list";
import { useDivisionArea } from "@/features/objectives/division-area";
import { RiskHelp } from "@/features/objectives/components/risk-help";
import { useDeleteObjective } from "@/features/objectives/mutations";
import { useObjective, usePrefetchObjectiveKpis } from "@/features/objectives/queries";
import { currentYear, yearElapsedPercent } from "@/features/objectives/year";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailOwner } from "@/shared/detail/detail-owner-meta";
import { DetailPage, DetailSection, type DetailCrumb } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";
import { CappedAchievementHelp } from "@/shared/display/capped-achievement-help";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskStatusBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ObjectiveDialog = lazyWithRetry(
  () => import("@/features/objectives/components/objective-dialog"),
);
const PeopleSheet = lazyWithRetry(() => import("@/features/objectives/components/people-sheet"));
const DeleteDialog = lazyWithRetry(() => import("@/features/objectives/components/delete-dialog"));

const routeApi = getRouteApi("/_app/objectives/$objectiveId/");

/** Area › division (hierarchy, D-19), named by `ObjectiveDetail.division_name`. */
function useObjectiveCrumbs(objective: ObjectiveDetail): DetailCrumb[] {
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const area = i18n._(divisionArea.label);
  const year = objective.year !== currentYear() ? objective.year : undefined;
  const search = { division: objective.division_id, ...(year ? { year } : {}) };
  // "My division" opens the division itself, so it is not a crumb of its own (F-r3-065: two
  // segments to the same page).
  const divisionCrumb = {
    label: objective.division_name,
    link: { to: "/division", search },
  } satisfies DetailCrumb;
  return divisionArea.parent
    ? [{ label: area, link: { to: divisionArea.to } }, divisionCrumb]
    : [divisionCrumb];
}

function ObjectiveView({ objective }: { objective: ObjectiveDetail }) {
  const { t } = useLingui();
  const format = useFormat();
  const navigate = useNavigate();
  const crumbs = useObjectiveCrumbs(objective);
  const divisionArea = useDivisionArea();
  // `ObjectiveDetail.permissions` (display hints). Still optional in the contract: a response
  // without them shows no edit controls (fail closed).
  const perms = objective.permissions;
  const canEdit = perms?.can_edit === true;
  const canDelete = perms?.can_delete === true;
  const canManagePeople = perms?.can_manage_people === true;
  const pastYear = objective.year < currentYear();

  const editOverlay = useOverlayParam("edit");
  const peopleOverlay = useOverlayParam("people");
  const editOpen = canEdit && editOverlay.value === "objective";
  const peopleOpen = peopleOverlay.value === "edit";
  const editMounted = useMountAfterFirstOpen(editOpen);
  const peopleMounted = useMountAfterFirstOpen(peopleOpen);
  const del = useDeleteObjective();
  const [deleteOpen, setDeleteOpen] = useState(false);
  // While the KPI weights are edited inline, "Save weights" is the one primary (W-31).
  const [editingWeights, setEditingWeights] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);

  const members = objective.people.filter((p) => p.role === "member").map((p) => p.user);
  const reviewers = objective.people.filter((p) => p.role === "reviewer").map((p) => p.user);
  const name = objective.name;
  const year = objective.year;
  const kpiCount = objective.kpis.length;
  const elapsed = format.percent(yearElapsedPercent(year));

  // Delete: hidden for a role that can't delete; with KPIs it is blocked by state, so it stays
  // listed, disabled, with the reason (the API answers 409 objective_has_kpis).
  const more: DetailAction[] = canDelete
    ? [
        {
          id: "delete",
          label: t`Delete objective`,
          icon: Trash2Icon,
          destructive: true,
          disabledReason: kpiCount > 0 ? t`Delete its KPIs first.` : undefined,
          onSelect: () => setDeleteOpen(true),
        },
      ]
    : [];

  return (
    <DetailPage
      title={name}
      module={t`Objectives`}
      recordId={objective.id}
      crumbs={crumbs}
      navArea={divisionArea.to}
      // Risk, division · year, creator, ID: two lines on phones from the first paint (F-r8-010).
      metaLinesOnPhone={2}
      status={
        <span className="inline-flex items-center gap-1">
          <RiskStatusBadge status={objective.risk_status} />
          <RiskHelp />
        </span>
      }
      meta={
        <>
          <span className="font-numeric tabular-nums">
            {`${objective.division_name} · ${year}`}
          </span>
          <DetailOwner user={objective.created_by_user} />
        </>
      }
      primaryAction={
        canEdit ? (
          <Button
            variant={editingWeights ? "outline" : "default"}
            className="pointer-coarse:h-11"
            onClick={() => editOverlay.open("objective")}
          >
            <PencilIcon aria-hidden="true" data-icon="inline-start" />
            {t`Edit objective`}
          </Button>
        ) : null
      }
      overflowActions={more}
      banner={
        pastYear && !canEdit ? (
          <DetailBanner icon={CalendarCheckIcon}>{t`Closed year · View only`}</DetailBanner>
        ) : null
      }
      facts={[
        {
          label: t`Achievement`,
          value: (
            <span className="flex items-center gap-1">
              <ProgressBar
                value={objective.achievement}
                label={t`Achievement`}
                className="min-w-0 flex-1"
              />
              <CappedAchievementHelp />
            </span>
          ),
        },
        {
          // Coverage (R2): the achievement counts measured scored KPIs only.
          label: t`Achievement source`,
          value: kpiCount > 0 ? <Coverage objective={objective} /> : t`No KPIs yet`,
        },
        {
          // "n · text" of the objective's mission; an archived one is marked (owner decision
          // 2026-12-12: objectives keep their mission when it is archived).
          label: t`Mission`,
          value: <MissionFact mission={objective.mission} />,
        },
        {
          label: t`Year elapsed`,
          value: <span className="font-numeric tabular-nums">{elapsed}</span>,
        },
        {
          label: t`KPIs`,
          value: <span className="font-numeric tabular-nums">{format.number(kpiCount)}</span>,
        },
      ]}
      main={
        <>
          {objective.description ? (
            <DetailSection id="objective-description-heading" title={t`Description`}>
              <p className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line">
                {objective.description}
              </p>
            </DetailSection>
          ) : null}
          <KnowledgeLinksSection
            targetType="objective"
            targetId={objective.id}
            links={objective.knowledge_links}
            canLink={perms?.can_link_knowledge === true}
            divisionId={objective.division_id}
            headingId="objective-knowledge-heading"
          />
        </>
      }
      // Audit trail for callers with `view_audit` only (api-gaps F-r4-011). `activity_version`
      // also moves when only a KPI changed (e.g. a new actual).
      activity={
        <RecordActivitySlot type="objective" id={objective.id} version={objective.activity_version} />
      }
      // KPIs open the main column, beside the aside (D-4, F-r4-012); cards while the column is
      // narrower than the table, so status and row actions stay visible (F-after-004).
      childList={<KpiSection objective={objective} onEditingWeightsChange={setEditingWeights} />}
      aside={
        <DetailSection
          id="people-heading"
          title={t`Members and reviewers`}
          card
          action={
            canManagePeople ? (
              <Button
                variant="outline"
                size="sm"
                className="pointer-coarse:h-11"
                onClick={() => peopleOverlay.open("edit")}
              >
                <UsersIcon aria-hidden="true" data-icon="inline-start" />
                <Trans>Manage members and reviewers</Trans>
              </Button>
            ) : null
          }
        >
          <ReadOnlyPeople members={members} reviewers={reviewers} />
        </DetailSection>
      }
    >
      {editMounted ? (
        <Suspense fallback={null}>
          <ObjectiveDialog
            open={editOpen}
            onClose={editOverlay.close}
            objectiveId={objective.id}
            year={objective.year}
          />
        </Suspense>
      ) : null}
      {peopleMounted ? (
        <Suspense fallback={null}>
          <PeopleSheet
            open={peopleOpen}
            onClose={peopleOverlay.close}
            objective={objective}
            canEdit={canManagePeople}
          />
        </Suspense>
      ) : null}
      {deleteMounted ? (
        <Suspense fallback={null}>
          <DeleteDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            title={t`Delete objective “${name}”?`}
            description={t`This can’t be undone.`}
            confirmLabel={t`Delete objective`}
            onConfirm={async () => {
              const back = objective.year !== currentYear() ? objective.year : undefined;
              await del.remove(objective);
              toast.add({ type: "success", title: t`Objective deleted` });
              void navigate({
                to: "/division",
                search: { division: objective.division_id, ...(back ? { year: back } : {}) },
              });
            }}
          />
        </Suspense>
      ) : null}
    </DetailPage>
  );
}

export function ObjectivePage() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  // The link names its real destination (W-33): "Go to My division", "Go to Organization".
  const area = useDivisionArea();
  const areaName = i18n._(area.label);
  const { objectiveId } = routeApi.useParams();
  // The owning nav entry comes from the route, not the loaded record: it is current while the
  // objective loads too (F-r3-051).
  useSetOwnedNavArea(area.to);
  const query = useObjective(objectiveId);
  // Header actions to reserve while loading (D-25, F-r6-007): a /me hint, display only.
  const perms = usePermissions();
  // KPIs load in parallel with the objective (keyed by the route param), not after it.
  usePrefetchObjectiveKpis(objectiveId);
  if (query.data) return <ObjectiveView objective={query.data} />;
  return (
    <DetailFallback
      actions={perms?.manage_objectives === true ? "row" : false}
      metaLinesOnPhone={2}
      query={query}
      validId={isRecordId(objectiveId)}
      objectName={t`Objective`}
      errorTitle={t`Objective couldn’t be loaded`}
      unavailable={{
        title: t`Objective not available`,
        list: { label: t`Go to ${areaName}`, link: { to: area.to } },
      }}
    />
  );
}

/** "Measured n of m KPIs (weight x%)" (R2); "Monitoring only" when no KPI is scored. */
function Coverage({ objective }: { objective: ObjectiveDetail }) {
  const { t } = useLingui();
  const format = useFormat();
  const measured = objective.measured_kpi_count;
  const scored = objective.scored_kpi_count;
  const weight = format.percent(objective.measured_weight);
  if (scored === 0) return <span>{t`Monitoring only`}</span>;
  return (
    <span className="font-numeric tabular-nums">
      <CoverageText measured={measured} scored={scored} weight={weight} />
    </span>
  );
}

function MissionFact({ mission }: { mission: Mission }) {
  const { t } = useLingui();
  const number = mission.number;
  return number === null ? (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span>{mission.text}</span>
      <StatusBadge tone="neutral" icon={ArchiveIcon}>
        {t`Archived`}
      </StatusBadge>
    </span>
  ) : (
    <span>
      <span className="font-numeric tabular-nums">{number}</span>
      {" · "}
      {mission.text}
    </span>
  );
}
