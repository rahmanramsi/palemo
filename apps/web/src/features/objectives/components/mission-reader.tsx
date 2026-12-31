import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Objective } from "@/api/generated/model/objective";
import { Button } from "@/components/ui/button";
import { ClampedText } from "@/shared/display/clamped-text";
import { useGoalListLink } from "@/features/objectives/components/goal-list";
import { GoalScore } from "@/features/objectives/components/goal-score";
import { ObjectiveTable } from "@/features/objectives/components/objective-table";
import type { MissionGroup } from "@/features/objectives/mission-list";
import { currentYear } from "@/features/objectives/year";
import type { DivisionGoals } from "@/features/objectives/use-division-goals";
import { EmptyState } from "@/shared/async/empty-state";
import { LoadMoreButton } from "@/shared/data-table/load-more";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import {
  ReaderBody,
  ReaderHeader,
  ReaderPending,
  ReaderTitle,
} from "@/shared/list-reader/reader-parts";

const OPEN_KPIS_MAX = 100;

export function MissionReader({
  group,
  divisionId,
  goals,
  year,
  late,
  addedKpiId,
  onEdit,
  onAddObjective,
  actions,
}: {
  group: MissionGroup | undefined;
  divisionId: string;
  goals: DivisionGoals;
  year: number;
  late: boolean;
  addedKpiId: string | null;
  onEdit: (() => void) | undefined;
  onAddObjective: (() => void) | undefined;
  actions: ((objective: Objective) => ReactNode) | undefined;
}) {
  const { t } = useLingui();
  if (goals.query.isPending) return <ReaderPending />;
  if (!group)
    return (
      <>
        <ReaderHeader />
        <ReaderBody>
          <EmptyState title={t`Mission not available`} />
        </ReaderBody>
      </>
    );
  return (
    <LoadedMission
      key={group.mission.id}
      group={group}
      divisionId={divisionId}
      goals={goals}
      year={year}
      late={late}
      addedKpiId={addedKpiId}
      onEdit={onEdit}
      onAddObjective={onAddObjective}
      actions={actions}
    />
  );
}

function useShowAddedKpi(kpiId: string | null) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!kpiId || shown.current === kpiId) return;
    const row = ref.current?.querySelector<HTMLElement>(`[data-kpi-row="${kpiId}"]`);
    if (!row) return;
    shown.current = kpiId;
    row.scrollIntoView({ block: "center" });
    row.querySelector<HTMLElement>("a[href]")?.focus({ preventScroll: true });
  });
  return ref;
}

function LoadedMission({
  group,
  divisionId,
  goals,
  year,
  late,
  addedKpiId,
  onEdit,
  onAddObjective,
  actions,
}: {
  group: MissionGroup;
  divisionId: string;
  goals: DivisionGoals;
  year: number;
  late: boolean;
  addedKpiId: string | null;
  onEdit: (() => void) | undefined;
  onAddObjective: (() => void) | undefined;
  actions: ((objective: Objective) => ReactNode) | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const { mission, summary, objectives } = group;
  const { number, text } = mission;
  const active = mission.archived_at === null;
  const missionNumber = number ?? "";
  const listLink = useGoalListLink({ divisionId, year, late: false });
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const listRef = useShowAddedKpi(addedKpiId);
  const [openAtFirst] = useState(
    () => objectives.reduce((sum, o) => sum + o.kpis.length, 0) <= OPEN_KPIS_MAX,
  );
  const holdsAdded = (id: string) =>
    addedKpiId !== null &&
    objectives.some((o) => o.id === id && o.kpis.some((kpi) => kpi.id === addedKpiId));
  const isOpen = (id: string) => (openAtFirst || holdsAdded(id)) !== toggled.has(id);
  const toggle = (id: string) =>
    setToggled((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const count = summary?.objective_count ?? objectives.length;
  const lateCount = summary?.objective_risk.late ?? 0;
  const expected = late ? lateCount : count;
  const partText = format.number(late ? expected : Math.min(objectives.length, expected));
  const wholeText = format.number(count);
  const partial = count > 0 && (late || objectives.length < count);
  const lateText = format.number(lateCount);
  const hasMore = goals.paging !== undefined && objectives.length < expected;

  return (
    <>
      <ReaderHeader>
        <div className="flex items-center gap-2">
          {onAddObjective && active ? (
            <Button
              type="button"
              variant="outline"
              aria-label={t`Add objective to mission ${missionNumber}`}
              onClick={onAddObjective}
            >
              <PlusIcon aria-hidden="true" data-icon="inline-start" />
              {t`Add objective`}
            </Button>
          ) : null}
          {onEdit && active ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title={t`Edit mission ${missionNumber}`}
              aria-label={t`Edit mission ${missionNumber}`}
              onClick={onEdit}
            >
              <PencilIcon aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </ReaderHeader>
      <ReaderBody className="max-w-[60rem]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <div className="flex min-h-6 flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums">
              {number === null ? t`Mission` : t`Mission ${number}`}
              {year === currentYear() ? null : <span>{year}</span>}
              {active ? null : (
                <StatusBadge tone="neutral" icon={ArchiveIcon}>
                  {t`Archived`}
                </StatusBadge>
              )}
            </div>
            <ClampedText lines={3}>
              <ReaderTitle>{text}</ReaderTitle>
            </ClampedText>
            <GoalScore value={summary?.achievement ?? null}>
              {partial || (!late && lateCount > 0) ? (
                <>
                  {partial ? (
                    <span>
                      {t`Objectives`} <span>{t`${partText} of ${wholeText}`}</span>
                    </span>
                  ) : null}
                  {!late && lateCount > 0 ? (
                    <Link
                      {...listLink({ risk: "late", mission: mission.id })}
                      resetScroll={false}
                      className="inline-flex min-h-6 items-center rounded-sm text-status-late underline-offset-4 hover:underline pointer-coarse:min-h-11"
                    >
                      {t`${lateText} late`}
                    </Link>
                  ) : null}
                </>
              ) : null}
            </GoalScore>
          </div>
          {objectives.length > 0 ? (
            <div ref={listRef}>
              <ObjectiveTable
                caption={
                  number === null ? t`Objectives of ${text}` : t`Objectives of mission ${number}`
                }
                objectives={objectives}
                year={year}
                isOpen={isOpen}
                onToggle={toggle}
                actions={actions}
              />
            </div>
          ) : hasMore ? null : late ? (
            <EmptyState kind="no-results" />
          ) : (
            <EmptyState title={t`No objectives yet`} />
          )}
          {goals.paging && hasMore ? (
            <LoadMoreButton {...goals.paging}>{t`Load more objectives`}</LoadMoreButton>
          ) : null}
        </div>
      </ReaderBody>
    </>
  );
}
