import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { projectStatusLabels, projectStatusOptions } from "@/features/projects/labels";
import { projectsRoute } from "@/features/projects/queries";
import { FilterCheckbox } from "@/shared/data-table/filter-checkbox";
import type { FilterChip } from "@/shared/data-table/filter-chips";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { ListToolbar } from "@/shared/data-table/list-toolbar";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ProjectLateHelp } from "@/shared/display/late-help";
import { SelectField } from "@/shared/forms/select-field";

export const projectFilterKeys = ["q", "status", "risk"] as const;

export function ProjectsFilters() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const { q, status, risk } = projectsRoute.useSearch();
  const chips: FilterChip[] = [
    ...(status
      ? [{ key: "status", name: t`Status`, value: i18n._(projectStatusLabels[status]) }]
      : []),
    ...(risk ? [{ key: "risk", value: t`Late` }] : []),
  ];
  return (
    <ListToolbar
      label={t`Filter projects`}
      search={<ListSearchBox q={q} placeholder={t`Project name`} />}
      filter={{
        title: t`Filter projects`,
        chips,
        fields: (
          <>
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
            <FilterCheckbox
              label={t`Late`}
              help={<ProjectLateHelp />}
              checked={risk === "late"}
              onChange={(late) => list.setFilters({ risk: late ? "late" : undefined })}
            />
          </>
        ),
      }}
    />
  );
}
