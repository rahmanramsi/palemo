import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { projectStatusLabels, projectStatusOptions } from "@/features/projects/labels";
import { projectsRoute } from "@/features/projects/queries";
import { FilterCheckbox } from "@/shared/data-table/filter-checkbox";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ProjectLateHelp } from "@/shared/display/late-help";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectControl } from "@/shared/forms/select-field";
import { DivisionSelectField } from "@/shared/pickers/division-select";

export const projectFilterKeys = ["q", "status", "risk"] as const;

export function ProjectsFilters() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { division, q, status, risk } = projectsRoute.useSearch();
  return (
    <div
      role="search"
      aria-label={t`Filter projects`}
      className="flex flex-wrap items-center gap-x-4 gap-y-2"
    >
      {division ? (
        <FilterLabels hidden>
          <DivisionSelectField
            label={t`Division`}
            value={division}
            required
            className="w-64 max-md:w-full"
            onValueChange={(id) => list.setFilters({ division: id })}
          />
        </FilterLabels>
      ) : null}
      <ListSearchBox q={q} placeholder={t`Project name`} className="w-64 max-md:w-full" />
      <SelectControl
        aria-label={t`Status`}
        className="w-40"
        value={status}
        allLabel={t`All statuses`}
        options={projectStatusOptions.map((value) => ({
          value,
          label: i18n._(projectStatusLabels[value]),
        }))}
        onValueChange={(value) => list.setFilters({ status: value })}
      />
      <FilterCheckbox
        label={t`Late`}
        help={<ProjectLateHelp />}
        checked={risk === "late"}
        onChange={(checked) => list.setFilters({ risk: checked ? "late" : undefined })}
      />
    </div>
  );
}
