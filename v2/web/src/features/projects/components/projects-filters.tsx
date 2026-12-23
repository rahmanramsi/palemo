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

export const projectFilterKeys = ["q", "status", "risk"] as const;

export function ProjectsFilters() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { q, status, risk } = projectsRoute.useSearch();
  return (
    <CollapsibleFilters
      label={t`Filter projects`}
      search={<ListSearchBox q={q} placeholder={t`Project name`} />}
      activeCount={[status, risk].filter(Boolean).length}
      primary={2}
      onClearAll={() => list.clearFilters(["status", "risk"])}
      className="lg:max-w-5xl"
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
        help={<RiskHelp kind="project" />}
        value={risk}
        allLabel={t`All risks`}
        options={riskOptions.map((value) => ({ value, label: i18n._(riskLabels[value]) }))}
        onChange={(value) => list.setFilters({ risk: value })}
      />
    </CollapsibleFilters>
  );
}
