import { useLingui } from "@lingui/react/macro";

import type { ObjectiveDetail } from "@/api/generated/model/objectiveDetail";
import {
  PanelError,
  PanelFact,
  panelFactsClass,
  PanelPending,
} from "@/features/dashboard/panel/panel-parts";
import { GoalScore } from "@/features/objectives/components/goal-score";
import { GoalLink } from "@/features/objectives/goals/goal-link";
import { ObjectiveMenu } from "@/features/objectives/goals/goal-menus";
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
import { useObjective } from "@/features/objectives/queries";
import { ClampedText } from "@/shared/display/clamped-text";
import { PersonTime } from "@/shared/display/person-time";
import { ReaderBody, ReaderTitle } from "@/shared/list-reader/reader-parts";

function LoadedObjective({ objective }: { objective: ObjectiveDetail }) {
  const { t } = useLingui();
  const members = peopleOf(objective, "member");
  const reviewers = peopleOf(objective, "reviewer");
  return (
    <ReaderBody className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 pt-1 text-sm text-muted-foreground tabular-nums">
            {t`Objective`} · {objective.year}
          </p>
          <span className="-my-1 -me-2 shrink-0">
            <ObjectiveMenu
              objective={{ ...objective, version: objective.activity_version }}
              deleteVersion={objective.version}
              without={["weights", "add-kpi"]}
            />
          </span>
        </div>
        <ClampedText lines={3}>
          <ReaderTitle dir="auto">{objective.name}</ReaderTitle>
        </ClampedText>
        <GoalStates
          year={objective.year}
          editable={objective.permissions?.can_edit === true}
          late={objective.risk_status === "late"}
        />
        <GoalScore value={objective.achievement}>
          {objective.measured_kpi_count < objective.scored_kpi_count ? (
            <ObjectiveCoverage objective={objective} />
          ) : null}
        </GoalScore>
      </header>
      <dl className={panelFactsClass}>
        <PanelFact label={t`Mission`}>
          <GoalLink
            target={{ kind: "mission", id: objective.mission.id }}
            className="line-clamp-3"
            title={objective.mission.text}
          >
            {objective.mission.text}
          </GoalLink>
        </PanelFact>
        <PanelFact label={t`Division`}>{objective.division_name}</PanelFact>
        {members.length > 0 ? (
          <PanelFact label={t`Members`}>
            <GoalPeople people={members} divisionId={objective.division_id} />
          </PanelFact>
        ) : null}
        {reviewers.length > 0 ? (
          <PanelFact label={t`Reviewers`}>
            <GoalPeople people={reviewers} divisionId={objective.division_id} />
          </PanelFact>
        ) : null}
        <PanelFact label={t`Created`}>
          <PersonTime name={objective.created_by_user?.name} at={objective.created_at} />
        </PanelFact>
        {objective.updated_at === objective.created_at ? null : (
          <PanelFact label={t`Updated`}>
            <PersonTime at={objective.updated_at} />
          </PanelFact>
        )}
      </dl>
      {objective.description ? (
        <section className="grid min-w-0 gap-2 text-sm">
          <h3 className="font-sans text-sm font-semibold">{t`Description`}</h3>
          <ClampedText lines={4}>{objective.description}</ClampedText>
        </section>
      ) : null}
      <div className="grid min-w-0 gap-3">
        <ObjectiveKpis objective={objective} compact />
        <div className="flex flex-wrap gap-2 empty:hidden">
          <AddKpiLink objective={objective} />
          <ManagePeopleButton objective={objective} variant="ghost" />
        </div>
      </div>
      <GoalHistory type="objective" id={objective.id} version={objective.activity_version} />
    </ReaderBody>
  );
}

export function ObjectiveRecord({ objectiveId }: { objectiveId: string }) {
  const { t } = useLingui();
  const query = useObjective(objectiveId);
  if (query.data) return <LoadedObjective objective={query.data} />;
  if (query.error)
    return (
      <PanelError
        error={query.error}
        errorTitle={t`Objective couldn’t be loaded`}
        unavailableTitle={t`Objective not available`}
        onRetry={() => void query.refetch()}
      />
    );
  return <PanelPending />;
}
