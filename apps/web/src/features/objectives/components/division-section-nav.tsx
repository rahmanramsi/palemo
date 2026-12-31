import { useLingui } from "@lingui/react/macro";
import { Link, useSearch } from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";

import type { Division } from "@/api/generated/model/division";
import { useSwitchingClick } from "@/app/active-division";
import { originOfRoute } from "@/app/navigation-origin";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { setsUpDivision } from "@/features/objectives/access";
import { preloadDivisionGoalMap } from "@/features/objectives/goal-map/lazy";
import type { YearCounts } from "@/features/objectives/mission-list";
import { SkeletonText } from "@/shared/async/skeletons";
import { useFormat } from "@/shared/lib/format";
import { usePermissions } from "@/shared/lib/permissions";
import { cn } from "@/shared/lib/utils";

export type DivisionSection = "objectives" | "map" | "kpis" | "members" | "teams";

const triggerClass =
  "flex-none gap-1.5 px-2.5 max-md:flex-auto max-md:px-2 pointer-coarse:min-w-11 pointer-coarse:active:bg-background/60";

function Count({ value }: { value: number | undefined }) {
  const format = useFormat();
  return (
    <span className="inline-block min-w-[2ch] font-normal text-muted-foreground tabular-nums max-[22.4375rem]:sr-only">
      {value === undefined ? null : format.number(value)}
    </span>
  );
}

export function DivisionSectionNav({
  divisionId,
  section,
  year,
  division,
  counts,
  className,
}: {
  divisionId: string | undefined;
  section: DivisionSection;
  year: number | undefined;
  division: Division | undefined;
  counts: Partial<YearCounts>;
  className?: string;
}) {
  const { t } = useLingui();
  const from = useSearch({ strict: false, select: (s) => originOfRoute("/_app/division/", s) });
  const search = {
    ...(year ? { year } : {}),
    ...(from && from !== "division" ? { from } : {}),
  };
  const onClick = useSwitchingClick(divisionId);
  const teams = divisionId && division !== undefined && setsUpDivision(division);
  const setsUpDivisions = usePermissions()?.manage_organization === true;
  const teamsPending = division === undefined && setsUpDivisions;
  const rowRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    const tab = row?.querySelector("[aria-selected=true]");
    if (!row || !tab) return;
    const over = tab.getBoundingClientRect().right - row.getBoundingClientRect().right;
    if (over > 0) row.scrollLeft += over;
  }, [section, teams]);
  return (
    <Tabs
      ref={rowRef}
      value={section}
      className={cn(
        "min-w-0 shrink-0 max-md:w-full max-md:shrink max-md:overflow-x-auto max-md:overscroll-x-contain max-md:[scrollbar-width:none]",
        className,
      )}
    >
      <TabsList aria-label={t`Division`} className="max-md:w-max max-md:min-w-full">
        <TabsTrigger
          value="objectives"
          nativeButton={false}
          className={triggerClass}
          render={<Link to="/division" search={search} onClick={onClick} />}
        >
          {t`Objectives`}
          <Count value={counts.objectives} />
        </TabsTrigger>
        <TabsTrigger
          value="map"
          nativeButton={false}
          className={triggerClass}
          onPointerEnter={preloadDivisionGoalMap}
          onFocus={preloadDivisionGoalMap}
          render={<Link to="/division" search={{ ...search, view: "map" }} onClick={onClick} />}
        >
          {t`Map`}
        </TabsTrigger>
        <TabsTrigger
          value="kpis"
          nativeButton={false}
          className={triggerClass}
          render={<Link to="/division/kpis" search={search} onClick={onClick} />}
        >
          {t`KPIs`}
          <Count value={counts.kpis} />
        </TabsTrigger>
        <TabsTrigger
          value="members"
          nativeButton={false}
          className={triggerClass}
          render={<Link to="/division/members" search={search} onClick={onClick} />}
        >
          {t`Members`}
          <Count value={division?.member_count} />
        </TabsTrigger>
        {teams ? (
          <TabsTrigger
            value="teams"
            nativeButton={false}
            className={triggerClass}
            render={
              <Link
                to="/org/divisions/$divisionId"
                params={{ divisionId }}
                search={year ? { year } : {}}
              />
            }
          >
            {t`Teams`}
            <Count value={division.team_count} />
          </TabsTrigger>
        ) : teamsPending ? (
          <span
            aria-hidden="true"
            className={cn(
              "relative inline-flex items-center border border-transparent text-sm font-medium",
              triggerClass,
            )}
          >
            <span className="invisible">{t`Teams`}</span>
            <span className="invisible">
              <Count value={undefined} />
            </span>
            <SkeletonText className="absolute inset-x-2 top-1/2 h-4 -translate-y-1/2" />
          </span>
        ) : null}
      </TabsList>
    </Tabs>
  );
}
