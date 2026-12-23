import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";

import type { Division } from "@/api/generated/model/division";
import { useSwitchingClick } from "@/app/active-division";
import { originOfRoute } from "@/app/navigation-origin";
import { setsUpDivision } from "@/features/objectives/components/division-facts";
import { SkeletonText } from "@/shared/async/skeletons";
import { SectionNav, SectionNavLink } from "@/shared/components/section-nav";
import { usePermissions } from "@/shared/lib/permissions";

export function DivisionSectionNav({
  divisionId,
  year,
  division,
}: {
  divisionId: string | undefined;
  year: number | undefined;
  division: Division | undefined;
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
    <SectionNav label={t`Division`}>
      <SectionNavLink
        to="/division"
        search={search}
        activeOptions={{ exact: true }}
        onClick={onClick}
      >
        {t`Objectives`}
      </SectionNavLink>
      <SectionNavLink to="/division/kpis" search={search} onClick={onClick}>
        {t`KPIs`}
      </SectionNavLink>
      <SectionNavLink to="/division/members" search={search} onClick={onClick}>
        {t`Members`}
      </SectionNavLink>
      {teams ? (
        <SectionNavLink
          to="/org/divisions/$divisionId"
          params={{ divisionId }}
          activeOptions={{ exact: true }}
        >
          {t`Teams`}
        </SectionNavLink>
      ) : teamsPending ? (
        <li aria-hidden="true" className="-mb-px inline-flex min-h-11 items-center px-1 md:min-h-9">
          <span className="relative text-sm font-medium">
            <span className="invisible">{t`Teams`}</span>
            <SkeletonText className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2" />
          </span>
        </li>
      ) : null}
    </SectionNav>
  );
}
