// Sibling-page links of the division frame (IA-19, IA-36), split from division-header.tsx.
import { useLingui } from "@lingui/react/macro";

import type { Division } from "@/api/generated/model/division";
import { setsUpDivision } from "@/features/objectives/components/division-facts";
import { SkeletonText } from "@/shared/async/skeletons";
import { SectionNav, SectionNavLink } from "@/shared/components/section-nav";
import { usePermissions } from "@/shared/lib/permissions";

/**
 * Links between the division's sibling pages (IA-19, IA-36): Objectives (/division), KPIs
 * (/division/kpis), Members (/division/members) and, for whoever sets the division up (admins, `can_manage_supervisors`),
 * Teams (/org/divisions/$id: teams and supervisors). The division and year stay in the URL.
 */
export function DivisionSectionNav({
  divisionId,
  year,
  division,
}: {
  divisionId: string | undefined;
  year: number | undefined;
  /** The loaded division: its permissions decide whether the Teams page is listed (display only). */
  division: Division | undefined;
}) {
  const { t } = useLingui();
  const search = { ...(divisionId ? { division: divisionId } : {}), ...(year ? { year } : {}) };
  const teams = divisionId && division !== undefined && setsUpDivision(division);
  // Until the division (and so its permission) is known, the row shows its final geometry
  // (D-25, F-r6-007): a text skeleton where Teams will be for whoever sets divisions up (the
  // /me hint `manage_organization`, display only), nothing for the others. It is the last link,
  // so a wrong guess moves nothing.
  const setsUpDivisions = usePermissions()?.manage_organization === true;
  const teamsPending = division === undefined && setsUpDivisions;
  return (
    <SectionNav label={t`Division`}>
      <SectionNavLink to="/division" search={search} activeOptions={{ exact: true }}>
        {t`Objectives`}
      </SectionNavLink>
      <SectionNavLink to="/division/kpis" search={search}>
        {t`KPIs`}
      </SectionNavLink>
      <SectionNavLink to="/division/members" search={search}>
        {t`Members`}
      </SectionNavLink>
      {teams ? (
        <SectionNavLink
          to="/org/divisions/$divisionId"
          params={{ divisionId }}
          activeOptions={{ exact: true }}
        >
          {/* No count on any sibling link (F-r8-021: all or none; Objectives and Members have
              none in the contract, api-gaps F-r7-033). The Teams fact above shows the count. */}
          {t`Teams`}
        </SectionNavLink>
      ) : teamsPending ? (
        <li aria-hidden="true" className="-mb-px inline-flex min-h-11 items-center px-1 md:min-h-9">
          {/* The label's own width (its text, invisible) under the skeleton bar. */}
          <span className="relative text-sm font-medium">
            <span className="invisible">{t`Teams`}</span>
            <SkeletonText className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2" />
          </span>
        </li>
      ) : null}
    </SectionNav>
  );
}
