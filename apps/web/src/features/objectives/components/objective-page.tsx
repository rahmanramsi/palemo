import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { PencilIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import { Button } from "@/components/ui/button";
import { PanelScroller } from "@/features/dashboard/panel/side-panel";
import { useObjectiveAccess } from "@/features/objectives/access";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { GoalActionsProvider } from "@/features/objectives/goals/goal-actions";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { ObjectiveMenu } from "@/features/objectives/goals/goal-menus";
import { GoalPanelHost } from "@/features/objectives/goals/goal-panel";
import { parseGoalStack } from "@/features/objectives/goals/goal-ref";
import { LongTitle, useGoalCrumb } from "@/features/objectives/goals/goal-page-parts";
import { useMissionSource } from "@/features/objectives/goals/goal-tree-queries";
import { GoalLink } from "@/features/objectives/goals/goal-link";
import { ObjectiveKpis } from "@/features/objectives/goals/objective-kpis";
import {
  AddKpiLink,
  GoalHistory,
  GoalPeople,
  GoalStates,
  ManagePeopleButton,
  ObjectiveCoverage,
  peopleOf,
} from "@/features/objectives/goals/objective-parts";
import { useObjective, usePrefetchObjectiveKpis } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { cardClass } from "@/shared/components/card";
import { PageFrame } from "@/shared/components/page-frame";
import { isRecordId } from "@/shared/detail/record-id";
import { DetailFallback } from "@/shared/detail/detail-states";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { ClampedText } from "@/shared/display/clamped-text";
import { PersonTime } from "@/shared/display/person-time";
import { ProgressBar } from "@/shared/display/progress-bar";
import { cn } from "@/shared/lib/utils";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const routeApi = getRouteApi("/_app/objectives/$objectiveId/");

const columnsClass =
  "grid grid-cols-[minmax(0,1fr)] items-start gap-4 @min-[56rem]/objective:grid-cols-[minmax(0,1fr)_17.5rem] @min-[56rem]/objective:grid-rows-[auto_1fr]";

function BarActions({ objective }: { objective: ObjectiveDetail }) {
  const { t } = useLingui();
  const phone = useIsMobile();
  const actions = useGoalActions();
  const canEdit = objective.permissions?.can_edit === true;
  return (
    <>
      {canEdit && !phone ? (
        <Button variant="outline" onClick={() => actions.editObjective(objective.id)}>
          <PencilIcon aria-hidden="true" data-icon="inline-start" />
          {t`Edit objective`}
        </Button>
      ) : null}
      <AddKpiLink objective={objective} variant="default" className={barActionSizeClass}>
        <BarActionLabel icon={PlusIcon} label={t`Add KPI`} />
      </AddKpiLink>
      <ObjectiveMenu
        objective={{ ...objective, version: objective.activity_version }}
        deleteVersion={objective.version}
        without={phone ? ["weights", "add-kpi"] : ["weights", "add-kpi", "edit"]}
        className="pointer-coarse:size-11"
      />
    </>
  );
}

function BarActionsPlace() {
  const { t } = useLingui();
  const phone = useIsMobile();
  const leads = useObjectiveAccess().leadsAny;
  return (
    <>
      {leads && !phone ? (
        <Button variant="outline" disabled aria-hidden="true" tabIndex={-1} className="invisible">
          <PencilIcon aria-hidden="true" data-icon="inline-start" />
          {t`Edit objective`}
        </Button>
      ) : null}
      {leads ? (
        <Button
          disabled
          aria-hidden="true"
          tabIndex={-1}
          className={cn(barActionSizeClass, "invisible")}
        >
          <BarActionLabel icon={PlusIcon} label={t`Add KPI`} />
        </Button>
      ) : null}
      <span aria-hidden="true" className="size-9 pointer-coarse:size-11" />
    </>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1">
      <dt className="text-[0.8125rem]/5 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Properties({ objective }: { objective: ObjectiveDetail }) {
  const { t } = useLingui();
  const members = peopleOf(objective, "member");
  const reviewers = peopleOf(objective, "reviewer");
  const { mission } = objective;
  return (
    <aside
      aria-label={t`Details`}
      className={cn(cardClass, "grid gap-4 p-4 text-sm @min-[56rem]/objective:row-span-2")}
    >
      <dl className="grid gap-4">
        <Section label={t`Achievement`}>
          <ProgressBar
            value={objective.achievement}
            label={t`Achievement`}
            className="min-h-7 *:last:text-base *:last:font-semibold"
          />
          <span className="block text-[0.8125rem] text-muted-foreground tabular-nums empty:hidden">
            <ObjectiveCoverage objective={objective} />
          </span>
        </Section>
        {objective.year === currentYear() ? null : (
          <Section label={t`Year`}>
            <span className="font-numeric tabular-nums">{objective.year}</span>
          </Section>
        )}
        <Section label={mission.number === null ? t`Archived mission` : t`Mission`}>
          <GoalLink
            target={{ kind: "mission", id: mission.id }}
            className="line-clamp-4"
            title={mission.text}
          >
            {mission.number === null ? mission.text : `${mission.number} · ${mission.text}`}
          </GoalLink>
        </Section>
        {members.length > 0 ? (
          <Section label={t`Members`}>
            <GoalPeople people={members} divisionId={objective.division_id} />
          </Section>
        ) : null}
        {reviewers.length > 0 ? (
          <Section label={t`Reviewers`}>
            <GoalPeople people={reviewers} divisionId={objective.division_id} />
          </Section>
        ) : null}
      </dl>
      <ManagePeopleButton objective={objective} variant="outline" />
      <dl className="grid gap-4 border-t pt-4">
        <Section label={t`Division`}>{objective.division_name}</Section>
        <Section label={t`Created`}>
          <PersonTime name={objective.created_by_user?.name} at={objective.created_at} />
        </Section>
        {objective.updated_at === objective.created_at ? null : (
          <Section label={t`Updated`}>
            <PersonTime at={objective.updated_at} />
          </Section>
        )}
      </dl>
    </aside>
  );
}

function ObjectiveBody({ objective }: { objective: ObjectiveDetail }) {
  return (
    <div className={columnsClass}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        <LongTitle name={objective.name} />
        <GoalStates
          year={objective.year}
          editable={objective.permissions?.can_edit === true}
          late={objective.risk_status === "late"}
        />
        {objective.description ? (
          <div className="max-w-[65ch] text-sm text-muted-foreground">
            <ClampedText lines={4}>
              <p className="whitespace-pre-line">{objective.description}</p>
            </ClampedText>
          </div>
        ) : null}
        <ObjectiveKpis objective={objective} compact={false} />
      </div>
      <Properties objective={objective} />
      <GoalHistory
        type="objective"
        id={objective.id}
        version={objective.activity_version}
        className={cn(cardClass, "p-4")}
      />
    </div>
  );
}

function BodyPending() {
  return (
    <div className={columnsClass}>
      <div className="grid gap-4" aria-hidden="true">
        <SkeletonBlock className="h-60 w-full rounded-lg" />
        <SkeletonBlock className="h-40 w-full rounded-lg" />
      </div>
      <SkeletonBlock className="h-96 w-full rounded-lg @min-[56rem]/objective:row-span-2" />
      <LoadingStatus />
    </div>
  );
}

export function ObjectivePage() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { objectiveId } = routeApi.useParams();
  const show = routeApi.useSearch({ select: (search) => search.show });
  const query = useObjective(objectiveId);
  const objective = query.data;
  usePrefetchObjectiveKpis(objectiveId);
  const year = objective?.year ?? currentYear();
  const goalCrumb = useGoalCrumb(objective);
  const crumbs = useOriginCrumbs(
    [goalCrumb],
    objective ? { id: objective.division_id, name: objective.division_name } : undefined,
  );
  const asksMission = parseGoalStack(show).some(
    (ref) => ref.kind === "mission" || ref.kind === "division",
  );
  const source = useMissionSource(objective?.division_id, year, asksMission);

  if (!objective && (query.error || !isRecordId(objectiveId)))
    return (
      <DetailFallback
        query={query}
        validId={isRecordId(objectiveId)}
        objectName={t`Objective`}
        errorTitle={t`Objective couldn’t be loaded`}
        unavailable={{
          title: t`Objective not available`,
          list: { label: t`Go to Goals`, link: { to: "/division" } },
        }}
      />
    );

  const topics =
    year < currentYear() || objective?.risk_status === "late"
      ? (["achievement", "late"] as const)
      : (["achievement"] as const);
  return (
    <GoalActionsProvider
      year={year}
      divisionId={objective?.division_id ?? null}
      objectiveId={objectiveId}
      canCreate
      onDeleted={(id) => {
        if (id === objectiveId) void navigate({ ...goalCrumb.link, replace: true });
      }}
    >
      <PageFrame
        title={objective?.name ?? t`Objective`}
        documentTitle={objective ? `${objective.name} – ${t`Objectives`}` : undefined}
        pending={!objective}
        crumbs={crumbs}
        body="fill"
        controls={<ReadingGuide topics={topics} />}
        actions={objective ? <BarActions objective={objective} /> : <BarActionsPlace />}
      >
        <GoalPanelHost source={source}>
          <PanelScroller key={objectiveId} name="objective" className="@container/objective">
            {objective ? (
              <ObjectiveBody key={objective.id} objective={objective} />
            ) : (
              <BodyPending />
            )}
          </PanelScroller>
        </GoalPanelHost>
      </PageFrame>
    </GoalActionsProvider>
  );
}
