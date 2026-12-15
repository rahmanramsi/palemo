import { useLingui } from "@lingui/react/macro";
import { useSearch } from "@tanstack/react-router";

import type { Division } from "@/api/generated/model/division";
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
    ...(divisionId ? { division: divisionId } : {}),
    ...(year ? { year } : {}),
    ...(from ? { from } : {}),
  };
  const teams = divisionId && division !== undefined && setsUpDivision(division);
  const permissions = usePermissions();
  const setsUpDivisions = permissions?.manage_organization === true;
  const managesTasks = permissions?.manage_objectives === true && !setsUpDivisions;
  const teamsPending = division === undefined && setsUpDivisions;
  return (
    <SectionNav label={t`Division`}>
      <SectionNavLink to="/division" search={search} activeOptions={{ exact: true }}>
        {t`Objectives`}
      </SectionNavLink>
      <SectionNavLink to="/division/kpis" search={search}>
        {t`KPIs`}
      </SectionNavLink>
      {managesTasks ? (
        <SectionNavLink to="/division/tasks" search={search}>
          {t`Tasks`}
        </SectionNavLink>
      ) : null}
      <SectionNavLink to="/division/members" search={search}>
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
