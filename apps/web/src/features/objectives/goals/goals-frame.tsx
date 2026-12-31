import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon, LockIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Division } from "@/api/generated/model/division";
import { GoalsTabs } from "@/app/shell/strategy/goals-tabs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { useObjectiveAccess } from "@/features/objectives/access";
import { ArchivedRow } from "@/features/objectives/components/division-archived-row";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { DivisionToolsMenu } from "@/features/objectives/goals/division-tools-menu";
import { useGoalActions } from "@/features/objectives/goals/goal-actions-context";
import { chooseGoalArea } from "@/features/objectives/goals/chosen-goal-area";
import type { GoalArea } from "@/features/objectives/goals/goal-area";
import { MISSIONS_MAX } from "@/features/objectives/missions";
import { currentYear } from "@/features/objectives/year";
import { PageFrame } from "@/shared/components/page-frame";
import { StatusBadge } from "@/shared/display/status-badge";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { DivisionSelectField } from "@/shared/pickers/division-select";

type SearchRecord = Record<string, unknown>;

const itemGone = {
  show: undefined,
  open: undefined,
  kpi: undefined,
  checkin: undefined,
  period: undefined,
};

function useGoalPlace() {
  const navigate = useNavigate();
  const go = (patch: SearchRecord) =>
    void navigate({
      to: ".",
      search: ((prev: SearchRecord) => ({ ...prev, ...itemGone, ...patch })) as never,
      resetScroll: false,
    });
  return {
    toDivision: (id: string | null) => {
      chooseGoalArea(id);
      go({ division: id ?? undefined });
    },
    toYear: (year: number) => go({ year }),
  };
}

function DivisionChoice({ area, division }: { area: GoalArea; division: Division | undefined }) {
  const { t } = useLingui();
  const { toDivision } = useGoalPlace();
  return (
    <FilterLabels hidden>
      <DivisionSelectField
        label={t`Division`}
        value={area.divisionId ?? undefined}
        knownLabel={division?.name}
        {...(area.wholeOrganization ? { allLabel: t`All divisions` } : { required: true })}
        className="w-48 min-w-0 max-md:w-auto max-md:flex-1"
        onValueChange={(id) => {
          if (id !== undefined || area.wholeOrganization) toDivision(id ?? null);
        }}
      />
    </FilterLabels>
  );
}

function AddMenuPlace() {
  const { t } = useLingui();
  return (
    <Button
      disabled
      aria-hidden="true"
      tabIndex={-1}
      className="pointer-coarse:h-11 max-md:w-11 max-md:px-0"
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      <span className="max-md:hidden">{t`Add`}</span>
      <ChevronDownIcon aria-hidden="true" data-icon="inline-end" className="max-md:hidden" />
    </Button>
  );
}

function AddMenu({ division, year }: { division: Division; year: number }) {
  const { t } = useLingui();
  const access = useObjectiveAccess();
  const actions = useGoalActions();
  const missions = division.missions.length;
  const full = missions >= MISSIONS_MAX;
  const canAddMission = access.canEditStatement(division);
  const canAddObjective = access.canCreate(division, year) === true;
  if (!canAddMission && !canAddObjective) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button aria-label={t`Add`} className="pointer-coarse:h-11 max-md:w-11 max-md:px-0" />
        }
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        <span className="max-md:hidden">{t`Add`}</span>
        <ChevronDownIcon aria-hidden="true" data-icon="inline-end" className="max-md:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {canAddMission ? (
          <DropdownMenuItem disabled={full} onClick={actions.addMission}>
            <span className="grid">
              {t`Add mission`}
              {full ? <span className="text-xs">{t`At most ${MISSIONS_MAX} missions`}</span> : null}
            </span>
          </DropdownMenuItem>
        ) : null}
        {canAddObjective ? (
          <DropdownMenuItem
            disabled={missions === 0}
            onClick={() => actions.addObjective({ divisionId: division.id })}
          >
            <span className="grid">
              {t`Add objective`}
              {missions === 0 ? <span className="text-xs">{t`No missions yet`}</span> : null}
            </span>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function GoalsFrame({
  view,
  area,
  year,
  division,
  tools,
  children,
}: {
  view: string;
  area: GoalArea;
  year: number;
  division: Division | undefined;
  tools?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const phone = useIsMobile();
  const access = useObjectiveAccess();
  const { toYear } = useGoalPlace();
  const closed = year < currentYear();
  const add = division ? (
    <AddMenu division={division} year={year} />
  ) : access.leads(area.divisionId) ? (
    <AddMenuPlace />
  ) : null;
  const choice = area.seesAll ? <DivisionChoice area={area} division={division} /> : null;
  return (
    <PageFrame
      title={t`Goals`}
      documentTitle={[division?.name, view, t`Goals`].filter(Boolean).join(" – ")}
      body="fill"
      leading={
        closed && access.canManage(division) === true ? (
          <StatusBadge icon={LockIcon} className="max-md:hidden">
            {t`Closed year · View only`}
          </StatusBadge>
        ) : null
      }
      controls={
        <>
          <YearSelect year={year} onChange={toYear} className="w-22 shrink-0 sm:w-24" />
          <ReadingGuide topics={closed ? ["achievement", "late"] : ["achievement"]} />
        </>
      }
      actions={<DivisionToolsMenu division={division} divisionId={area.divisionId} year={year} />}
      tabs={
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 max-md:py-1">
          <GoalsTabs className="max-md:-mb-1.5 max-md:min-w-0 max-md:flex-1 max-md:overflow-x-auto max-md:pb-1.5" />
          {phone ? add : null}
          {choice || tools || (add && !phone) ? (
            <div className="-mb-px flex min-h-11 items-center gap-2 max-md:w-full">
              {choice}
              {tools}
              {phone ? null : add}
            </div>
          ) : null}
        </div>
      }
    >
      {division ? (
        <ArchivedRow
          key={`archived-${division.id}`}
          division={division}
          className="shrink-0 px-4 pt-3"
        />
      ) : null}
      {children}
    </PageFrame>
  );
}
