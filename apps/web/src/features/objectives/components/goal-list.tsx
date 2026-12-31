import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useId, type ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import type { Objective } from "@/api/generated/model/objective";
import { useActiveDivisionId } from "@/app/active-division";
import { originOfRoute } from "@/app/navigation-origin";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { MissionGroup } from "@/features/objectives/mission-list";
import { MISSIONS_MAX } from "@/features/objectives/missions";
import { prefetchObjective } from "@/features/objectives/queries";
import type { DivisionGoals } from "@/features/objectives/use-division-goals";
import { EmptyState } from "@/shared/async/empty-state";
import { useFormat } from "@/shared/lib/format";
import { ListReader } from "@/shared/list-reader/list-reader";
import { ListRow } from "@/shared/list-reader/list-row";
import type { ListReaderGroup, RowLink } from "@/shared/list-reader/types";
import { useIsMobile } from "@/shared/overlays/use-media-query";

type GoalItem =
  | { kind: "mission"; id: string; group: MissionGroup }
  | { kind: "objective"; id: string; objective: Objective }
  | { kind: "add-mission"; id: string };

export type SelectedGoal = { kind: "mission" | "objective"; id: string };

const goalKey = ({ kind, id }: Pick<GoalItem, "kind" | "id">) => `${kind}:${id}`;
const objectivePrefix = "objective:";

export function useGoalListLink({
  divisionId,
  year,
  late,
}: {
  divisionId: string | undefined;
  year: number;
  late: boolean;
}) {
  const activeId = useActiveDivisionId();
  const from = useSearch({ strict: false, select: (s) => originOfRoute("/_app/division/", s) });
  return (patch: { mission?: string; risk?: "late" | undefined } = {}): RowLink => ({
    to: "/division",
    search: {
      year,
      ...(late ? { risk: "late" as const } : {}),
      ...(divisionId && (patch.mission || divisionId !== activeId) ? { division: divisionId } : {}),
      ...(from && from !== "division" ? { from } : {}),
      ...patch,
    },
  });
}

export function LateFilter({
  divisionId,
  year,
  late,
  disabled,
}: {
  divisionId: string | undefined;
  year: number;
  late: boolean;
  disabled: boolean;
}) {
  const { t } = useLingui();
  const id = useId();
  const navigate = useNavigate();
  const link = useGoalListLink({ divisionId, year, late: false });
  return (
    <div className="flex items-center gap-2 pointer-coarse:min-h-11">
      <Checkbox
        id={id}
        checked={late}
        disabled={disabled}
        onCheckedChange={(checked) =>
          void navigate({ ...link(checked ? { risk: "late" } : {}), resetScroll: false })
        }
      />
      <Label htmlFor={id} className="font-normal">
        {t`Late`}
      </Label>
    </div>
  );
}

function Percent({ value }: { value: number | null }) {
  const { t } = useLingui();
  const format = useFormat();
  return (
    <>
      <span className="sr-only">{t`Achievement`} </span>
      {value === null ? "–" : format.percent(value)}
    </>
  );
}

function MissionRow({ group, late }: { group: MissionGroup; late: boolean }) {
  const { t } = useLingui();
  const format = useFormat();
  const { mission, summary } = group;
  const number = mission.number;
  const lateCount = summary?.objective_risk.late ?? 0;
  const lateText = format.number(lateCount);
  return (
    <ListRow
      title={mission.text}
      time={<Percent value={summary?.achievement ?? null} />}
      snippet={number === null ? t`Archived` : t`Mission ${number}`}
      {...(!late && lateCount > 0
        ? { state: t`${lateText} late`, stateTone: "late" as const }
        : {})}
    />
  );
}

function RowBar({ value }: { value: number | null }) {
  const share = Math.min(100, Math.max(0, value ?? 0)) / 100;
  return (
    <span
      aria-hidden="true"
      className="my-1.75 block h-1.5 overflow-hidden rounded-full bg-muted group-data-selected/list-row:bg-foreground/10"
    >
      <span
        className="block h-full origin-left rounded-full bg-mark rtl:origin-right"
        style={{ transform: `scaleX(${share})` }}
      />
    </span>
  );
}

function ObjectiveRow({ objective }: { objective: Objective }) {
  const { t } = useLingui();
  return (
    <ListRow
      className="ps-4"
      title={objective.name}
      time={<Percent value={objective.achievement} />}
      snippet={<RowBar value={objective.achievement} />}
      {...(objective.risk_status === "late" ? { state: t`Late`, stateTone: "late" as const } : {})}
    />
  );
}

function AddMissionButton({
  division,
  variant,
  onClick,
}: {
  division: Division;
  variant: "ghost" | "outline";
  onClick: () => void;
}) {
  const { t } = useLingui();
  return (
    <Button
      type="button"
      variant={variant}
      {...(variant === "ghost" ? { className: "text-muted-foreground" } : {})}
      disabled={division.missions.length >= MISSIONS_MAX}
      onClick={onClick}
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Add mission`}
    </Button>
  );
}

function listGroups(
  goals: DivisionGoals,
  late: boolean,
  canAddMission: boolean,
): ListReaderGroup<GoalItem>[] {
  const shown = late ? goals.groups.filter((g) => g.objectives.length > 0) : goals.groups;
  const groups: ListReaderGroup<GoalItem>[] = shown.map((group) => ({
    id: group.mission.id,
    items: [
      { kind: "mission", id: group.mission.id, group },
      ...group.objectives.map((objective): GoalItem => ({
        kind: "objective",
        id: objective.id,
        objective,
      })),
    ],
  }));
  if (goals.paging) groups.push({ id: "more", items: [], paging: goals.paging });
  if (canAddMission && !late && groups.length > 0)
    groups.push({ id: "add-mission", items: [{ kind: "add-mission", id: "add-mission" }] });
  return groups;
}

export function GoalList({
  division,
  divisionId,
  year,
  late,
  goals,
  selected,
  canEditMissions,
  onAddMission,
  autoSelectFirst = true,
  readerEmpty,
  children,
}: {
  division: Division | undefined;
  divisionId: string | undefined;
  year: number;
  late: boolean;
  goals: DivisionGoals;
  selected: SelectedGoal | null;
  canEditMissions: boolean;
  onAddMission: () => void;
  autoSelectFirst?: boolean;
  readerEmpty?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const phone = useIsMobile();
  const listLink = useGoalListLink({ divisionId, year, late });
  const allLink = useGoalListLink({ divisionId, year, late: false });
  const canAddMission = canEditMissions && division !== undefined;

  const linkTo = (item: GoalItem): RowLink | null => {
    if (item.kind === "add-mission") return null;
    if (item.kind === "mission") return listLink({ mission: item.id });
    return {
      to: "/objectives/$objectiveId",
      params: { objectiveId: item.id },
      search: late ? { risk: "late" } : {},
    };
  };

  return (
    <ListReader<GoalItem>
      name="division-goals"
      scrollKey={`${divisionId ?? ""}:${year}:${late ? "late" : ""}`}
      listLabel={t`Missions and objectives`}
      readerLabel={t`Details`}
      groups={listGroups(goals, late, canAddMission)}
      getKey={goalKey}
      linkTo={linkTo}
      renderRow={(item) => {
        if (item.kind === "mission") return <MissionRow group={item.group} late={late} />;
        if (item.kind === "objective") return <ObjectiveRow objective={item.objective} />;
        return division ? (
          <li className="px-1 pt-2 max-md:px-3">
            <AddMissionButton division={division} variant="ghost" onClick={onAddMission} />
          </li>
        ) : null;
      }}
      selectedKey={selected ? goalKey(selected) : null}
      closeTo={listLink()}
      query={goals.query}
      errorTitle={t`Objectives couldn’t be loaded`}
      empty={
        <div className="max-md:pt-4">
          {late ? (
            <EmptyState
              kind="no-results"
              onClearFilters={() => void navigate({ ...allLink(), resetScroll: false })}
            />
          ) : (
            <EmptyState
              kind="no-data"
              title={t`No missions yet`}
              action={
                canAddMission ? (
                  <AddMissionButton division={division} variant="outline" onClick={onAddMission} />
                ) : undefined
              }
            />
          )}
        </div>
      }
      tools={
        phone ? null : (
          <div className="flex min-h-9 items-center">
            <LateFilter
              divisionId={divisionId}
              year={year}
              late={late}
              disabled={goals.objectiveCount === 0 && !late}
            />
          </div>
        )
      }
      autoSelectFirst={autoSelectFirst}
      readerEmpty={readerEmpty}
      skeletonLead={false}
      onPrefetch={(key) =>
        key.startsWith(objectivePrefix)
          ? prefetchObjective(queryClient, key.slice(objectivePrefix.length))
          : undefined
      }
    >
      {children}
    </ListReader>
  );
}
