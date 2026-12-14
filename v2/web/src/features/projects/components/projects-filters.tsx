import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { projectStatusLabels, projectStatusOptions, riskOptions } from "@/features/projects/labels";
import { projectsRoute } from "@/features/projects/queries";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { RiskHelp } from "@/shared/display/risk-help";
import { riskLabels } from "@/shared/display/status-badge";
import { SelectField } from "@/shared/forms/select-field";
import { DivisionLookupError } from "@/shared/lookups/division-lookup-error";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";

export const projectFilterKeys = ["q", "status", "risk", "division_id"] as const;

/** Filters for the projects list; every value lives in the URL (UX §9.3). */
export function ProjectsFilters() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { q, status, risk, division_id: divisionId } = projectsRoute.useSearch();
  const divisions = useDivisionLookup();
  return (
    <>
      <CollapsibleFilters
        label={t`Filter projects`}
        search={<ListSearchBox q={q} placeholder={t`Project name`} />}
        activeCount={[status, risk, divisionId].filter(Boolean).length}
        className="md:grid-cols-2 lg:max-w-5xl lg:grid-cols-4"
      >
        <SelectField
          label={t`Status`}
          value={status}
          allLabel={t`All statuses`}
          options={projectStatusOptions.map((value) => ({
            value,
            label: i18n._(projectStatusLabels[value]),
          }))}
          onChange={(value) => list.setFilters({ status: value })}
        />
        <SelectField
          label={t`Risk`}
          // The risk rule on the Risk filter: reachable in the phone's Filters panel, where the
          // table header with its "?" is hidden (W-36, F-r6-015: no free "Risk ?" line).
          help={<RiskHelp kind="project" />}
          value={risk}
          allLabel={t`All risks`}
          options={riskOptions.map((value) => ({ value, label: i18n._(riskLabels[value]) }))}
          onChange={(value) => list.setFilters({ risk: value })}
        />
        <DivisionSelectField
          label={t`Division`}
          value={divisionId}
          allLabel={t`All divisions`}
          onValueChange={(value) => list.setFilters({ division_id: value })}
        />
      </CollapsibleFilters>
      {/* The list still loads; without the lookup the division choices are missing. */}
      <DivisionLookupError lookup={divisions} />
    </>
  );
}
