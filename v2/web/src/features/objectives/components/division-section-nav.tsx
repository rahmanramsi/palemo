import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";

import type { Division } from "@/api/generated/model/division";
import { useSwitchingClick } from "@/app/active-division";
import { originOfRoute } from "@/app/navigation-origin";
import { setsUpDivision } from "@/features/objectives/access";
import type { YearCounts } from "@/features/objectives/mission-list";
import { SkeletonText } from "@/shared/async/skeletons";
import { SectionNav, SectionNavLink } from "@/shared/components/section-nav";
import { useFormat } from "@/shared/lib/format";
import { usePermissions } from "@/shared/lib/permissions";

function Count({ value }: { value: number | undefined }) {
  const format = useFormat();
  return (
    <span className="ms-1.5 inline-block min-w-[2ch] font-numeric font-normal text-muted-foreground tabular-nums">
      {value === undefined ? null : format.number(value)}
    </span>
  );
}

export function DivisionSectionNav({
  divisionId,
  year,
  division,
  counts,
  className,
}: {
  divisionId: string | undefined;
  year: number | undefined;
  division: Division | undefined;
  counts: Partial<YearCounts>;
  className?: string;
}) {
  const { t } = useLingui();
  const from = useSearch({ strict: false, select: (s) => originOfRoute("/_app/division/", s) });
  const search = {
    ...(year ? { year } : {}),
    ...(from ? { from } : {}),
  };
  const onClick = useSwitchingClick(divisionId);
  const teams = divisionId && division !== undefined && setsUpDivision(division);
  const setsUpDivisions = usePermissions()?.manage_organization === true;
  const teamsPending = division === undefined && setsUpDivisions;
  return (
    <SectionNav label={t`Division`} {...(className ? { className } : {})}>
      <SectionNavLink
        to="/division"
        search={search}
        activeOptions={{ exact: true }}
        onClick={onClick}
      >
        {t`Objectives`}
        <Count value={counts.objectives} />
      </SectionNavLink>
      <SectionNavLink to="/division/kpis" search={search} onClick={onClick}>
        {t`KPIs`}
        <Count value={counts.kpis} />
      </SectionNavLink>
      <SectionNavLink to="/division/members" search={search} onClick={onClick}>
        {t`Members`}
        <Count value={division?.member_count} />
      </SectionNavLink>
      {teams ? (
        <SectionNavLink
          to="/org/divisions/$divisionId"
          params={{ divisionId }}
          search={year ? { year } : {}}
          activeOptions={{ exact: true }}
        >
          {t`Teams`}
          <Count value={division.team_count} />
        </SectionNavLink>
      ) : teamsPending ? (
        <li aria-hidden="true" className="-mb-px inline-flex min-h-11 items-center px-1 md:min-h-9">
          <span className="relative text-sm font-medium">
            <span className="invisible">
              {t`Teams`}
              <Count value={undefined} />
            </span>
            <SkeletonText className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2" />
          </span>
        </li>
      ) : null}
    </SectionNav>
  );
}
