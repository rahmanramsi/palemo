import { useLingui } from "@lingui/react/macro";
import { ArchiveIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import { Button } from "@/components/ui/button";
import { PanelFact, panelFactsClass, PanelPending } from "@/features/dashboard/panel/panel-parts";
import { useObjectiveAccess } from "@/features/objectives/access";
import { GoalScore } from "@/features/objectives/components/goal-score";
import { ObjectiveTable } from "@/features/objectives/components/objective-table";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { MissionMenu } from "@/features/objectives/goals/goal-menus";
import { useGoalSource } from "@/features/objectives/goals/goal-panel-context";
import { missionGroups, type MissionGroup } from "@/features/objectives/mission-list";
import { currentYear } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ClampedText } from "@/shared/display/clamped-text";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { ReaderBody, ReaderTitle } from "@/shared/list-reader/reader-parts";

const OPEN_OBJECTIVES_MAX = 6;

function LoadedMission({
  group,
  division,
  year,
}: {
  group: MissionGroup;
  division: GoalTreeDivision;
  year: number;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const access = useObjectiveAccess();
  const actions = useGoalActions();
  const { mission, summary, objectives } = group;
  const { number, text } = mission;
  const active = mission.archived_at === null;
  const [openAtFirst] = useState(objectives.length <= OPEN_OBJECTIVES_MAX);
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setToggled((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const lateText = format.number(summary?.objective_risk.late ?? 0);
  const count = summary?.objective_count ?? objectives.length;
  const partText = format.number(objectives.length);
  const wholeText = format.number(count);
  const partial = objectives.length < count;
  const hasLate = (summary?.objective_risk.late ?? 0) > 0;
  const missionNumber = number ?? "";
  return (
    <ReaderBody className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 pt-1 text-sm text-muted-foreground tabular-nums">
            {number === null ? t`Mission` : t`Mission ${number}`} · {year}
          </p>
          <span className="-my-1 -me-2 shrink-0">
            <MissionMenu mission={mission} division={division} year={year} />
          </span>
        </div>
        <ClampedText lines={3}>
          <ReaderTitle dir="auto">{text}</ReaderTitle>
        </ClampedText>
        {active ? null : <StatusBadge icon={ArchiveIcon}>{t`Archived`}</StatusBadge>}
        <GoalScore value={summary?.achievement ?? null}>
          {partial || hasLate ? (
            <>
              {partial ? <span>{t`Objectives ${partText} of ${wholeText}`}</span> : null}
              {hasLate ? <span className="text-status-late">{t`${lateText} late`}</span> : null}
            </>
          ) : null}
        </GoalScore>
      </header>
      <dl className={panelFactsClass}>
        <PanelFact label={t`Division`}>{division.name}</PanelFact>
      </dl>
      <div className="grid min-w-0 gap-3">
        {objectives.length > 0 ? (
          <ObjectiveTable
            caption={
              number === null ? t`Objectives of ${text}` : t`Objectives of mission ${number}`
            }
            objectives={objectives}
            isOpen={(id) => openAtFirst !== toggled.has(id)}
            onToggle={toggle}
          />
        ) : (
          <EmptyState compact title={t`No objectives in ${year}`} />
        )}
        {active ? (
          <div className="flex flex-wrap gap-2 empty:hidden">
            {access.canCreate(division, year) === true ? (
              <Button
                variant="outline"
                onClick={() =>
                  actions.addObjective({ divisionId: division.id, missionId: mission.id })
                }
              >
                <PlusIcon aria-hidden="true" data-icon="inline-start" />
                {t`Add objective`}
              </Button>
            ) : null}
            {access.canEditStatement(division) ? (
              <Button variant="ghost" onClick={() => actions.editMission(mission.id)}>
                <PencilIcon aria-hidden="true" data-icon="inline-start" />
                {t`Edit mission ${missionNumber}`}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ReaderBody>
  );
}

export function MissionRecord({
  missionId,
  year,
}: {
  missionId: string;
  year?: number | undefined;
}) {
  const { t } = useLingui();
  const source = useGoalSource();
  for (const division of source?.divisions ?? []) {
    const group = missionGroups(division.missions, division.objectives).find(
      (item) => item.mission.id === missionId,
    );
    if (group)
      return <LoadedMission group={group} division={division} year={year ?? currentYear()} />;
  }
  if (source?.isPending) return <PanelPending />;
  return (
    <ReaderBody>
      <EmptyState title={t`Mission not available`} />
    </ReaderBody>
  );
}
