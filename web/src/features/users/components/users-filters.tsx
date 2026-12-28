import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { roleLabels, statusLabels, statusOptions } from "@/features/users/labels";
import { usersRoute } from "@/features/users/queries";
import { DivisionLookupError } from "@/shared/lookups/division-lookup-error";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";
import type { FilterChip } from "@/shared/data-table/filter-chips";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { ListToolbar } from "@/shared/data-table/list-toolbar";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";

const tenantRoles = ["manager", "admin"] as const;

export const userFilterKeys = ["q", "role", "status", "division_id", "ecopa_linked"] as const;

export function UsersFilters() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const list = useListSearch();
  const {
    role,
    status,
    division_id: divisionId,
    ecopa_linked: ecopaLinked,
    q,
  } = usersRoute.useSearch();
  const divisions = useDivisionLookup();
  const chips: FilterChip[] = [
    ...(role ? [{ key: "role", name: t`Role`, value: i18n._(roleLabels[role]) }] : []),
    ...(status ? [{ key: "status", name: t`Status`, value: i18n._(statusLabels[status]) }] : []),
    ...(divisionId
      ? [
          {
            key: "division_id",
            name: t`Division`,
            value: divisions.data?.byId.get(divisionId)?.name ?? "…",
          },
        ]
      : []),
    ...(ecopaLinked === undefined
      ? []
      : [
          {
            key: "ecopa_linked",
            name: t`Ecopa account`,
            value: ecopaLinked ? t`Linked to Ecopa` : t`Not linked`,
          },
        ]),
  ];
  return (
    <>
      <ListToolbar
        label={t`Filter users`}
        search={<ListSearchBox q={q} placeholder={t`Name or email`} />}
        filter={{
          title: t`Filter users`,
          chips,
          fields: (
            <>
              <SelectField
                label={t`Role`}
                value={role}
                allLabel={t`All roles`}
                options={tenantRoles.map((value) => ({ value, label: i18n._(roleLabels[value]) }))}
                onChange={(value) => list.setFilters({ role: value })}
              />
              <SelectField
                label={t`Status`}
                value={status}
                allLabel={t`All statuses`}
                options={statusOptions.map((value) => ({
                  value,
                  label: i18n._(statusLabels[value]),
                }))}
                onChange={(value) => list.setFilters({ status: value })}
              />
              <DivisionSelectField
                label={t`Division`}
                value={divisionId}
                allLabel={t`All divisions`}
                onValueChange={(value) => list.setFilters({ division_id: value })}
              />
              <SelectField
                label={t`Ecopa account`}
                value={ecopaLinked === undefined ? undefined : ecopaLinked ? "true" : "false"}
                allLabel={t`All accounts`}
                options={[
                  { value: "true", label: t`Linked to Ecopa` },
                  { value: "false", label: t`Not linked` },
                ]}
                onChange={(value) =>
                  list.setFilters({
                    ecopa_linked: value === undefined ? undefined : value === "true",
                  })
                }
              />
            </>
          ),
        }}
      />
      <DivisionLookupError lookup={divisions} />
    </>
  );
}
