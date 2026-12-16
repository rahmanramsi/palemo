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
import { RecordActivityButton } from "@/features/audit/record-activity-sheet";
import { KnowledgeLinksSection } from "@/features/knowledge/links/knowledge-links-section";
import { KpiSection } from "@/features/objectives/components/kpi-section";
import { CoverageText } from "@/features/objectives/components/objective-cells";
import { ReadOnlyPeople } from "@/features/objectives/components/people-list";
import { useDivisionArea } from "@/features/objectives/division-area";
import { useDeleteObjective } from "@/features/objectives/mutations";
import { useObjective, usePrefetchObjectiveKpis } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailPage, DetailSection, type DetailCrumb } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";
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

function useObjectiveCrumbs(objective: ObjectiveDetail): DetailCrumb[] {
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const area = i18n._(divisionArea.label);
  const year = objective.year !== currentYear() ? objective.year : undefined;
  const search = { division: objective.division_id, ...(year ? { year } : {}) };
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
  const [editingWeights, setEditingWeights] = useState(false);
  const deleteMounted = useMountAfterFirstOpen(deleteOpen);

  const members = objective.people.filter((p) => p.role === "member").map((p) => p.user);
  const reviewers = objective.people.filter((p) => p.role === "reviewer").map((p) => p.user);
  const name = objective.name;
  const year = objective.year;
  const kpiCount = objective.kpis.length;
  const monitored = objective.kpis.filter((k) => k.monitoring).length;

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
      crumbs={crumbs}
      navArea={divisionArea.to}
      status={<RiskStatusBadge status={objective.risk_status} />}
      meta={<span className="font-numeric tabular-nums">{year}</span>}
      info={{
        recordId: objective.id,
        createdBy: objective.created_by_user,
        createdAt: objective.created_at,
        updatedAt: objective.updated_at,
        facts: [{ label: t`Division`, value: objective.division_name }],
      }}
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
            <span className="grid gap-0.5">
              <ProgressBar value={objective.achievement} label={t`Achievement`} />
              <span className="text-xs text-muted-foreground">
                {kpiCount > 0 ? <Coverage objective={objective} /> : t`No KPIs yet`}
              </span>
            </span>
          ),
        },
        {
          label: t`Mission`,
          value: <MissionFact mission={objective.mission} />,
        },
        {
          label: t`KPIs`,
          value: (
            <span className="font-numeric tabular-nums">
              {format.number(kpiCount)}
              {monitored > 0 ? (
                <span className="text-muted-foreground">
                  {" · "}
                  {t`${monitored} monitoring`}
                </span>
              ) : null}
            </span>
          ),
        },
        {
          label: t`Task review`,
          value: objective.review_required ? t`Required` : t`Not required`,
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
          {objective.knowledge_links.length > 0 || perms?.can_link_knowledge === true ? (
            <KnowledgeLinksSection
              targetType="objective"
              targetId={objective.id}
              links={objective.knowledge_links}
              canLink={perms?.can_link_knowledge === true}
              divisionId={objective.division_id}
              headingId="objective-knowledge-heading"
            />
          ) : null}
        </>
      }
      activity={
        <RecordActivityButton
          type="objective"
          id={objective.id}
          version={objective.activity_version}
          recordName={objective.name}
        />
      }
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
  const area = useDivisionArea();
  const areaName = i18n._(area.label);
  const { objectiveId } = routeApi.useParams();
  useSetOwnedNavArea(area.to);
  const query = useObjective(objectiveId);
  const perms = usePermissions();
  usePrefetchObjectiveKpis(objectiveId);
  if (query.data) return <ObjectiveView objective={query.data} />;
  return (
    <DetailFallback
      actions={perms?.manage_objectives === true ? "row" : false}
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
