import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { roleLabels, statusLabels, statusOptions } from "@/features/users/labels";
import { usersRoute } from "@/features/users/queries";
import { DivisionLookupError } from "@/shared/lookups/division-lookup-error";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";
import { FilterBar, type FilterBarField } from "@/shared/data-table/filter-bar";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";

const tenantRoles = ["manager", "admin"] as const;

const userFieldKeys = ["role", "status", "division_id", "ecopa_linked"] as const;
export const userFilterKeys = ["q", ...userFieldKeys] as const;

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
  const roleField = t`Role`;
  const statusField = t`Status`;
  const divisionField = t`Division`;
  const ecopaField = t`Ecopa account`;
  const inlineLabel = (inline: boolean, label: string) => (inline ? { inlineLabel: label } : {});
  const fields: FilterBarField[] = [
    {
      key: "role",
      active: role !== undefined,
      width: "w-40",
      control: (inline) => (
        <SelectField
          label={roleField}
          {...inlineLabel(inline, roleField)}
          value={role}
          allLabel={t`All roles`}
          options={tenantRoles.map((value) => ({ value, label: i18n._(roleLabels[value]) }))}
          onChange={(value) => list.setFilters({ role: value })}
        />
      ),
    },
    {
      key: "status",
      active: status !== undefined,
      width: "w-44",
      control: (inline) => (
        <SelectField
          label={statusField}
          {...inlineLabel(inline, statusField)}
          value={status}
          allLabel={t`All statuses`}
          options={statusOptions.map((value) => ({ value, label: i18n._(statusLabels[value]) }))}
          onChange={(value) => list.setFilters({ status: value })}
        />
      ),
    },
    {
      key: "division_id",
      active: divisionId !== undefined,
      width: "w-48",
      control: (inline) => (
        <DivisionSelectField
          label={divisionField}
          {...inlineLabel(inline, divisionField)}
          value={divisionId}
          allLabel={t`All divisions`}
          onValueChange={(value) => list.setFilters({ division_id: value })}
        />
      ),
    },
    {
      key: "ecopa_linked",
      active: ecopaLinked !== undefined,
      width: "w-56",
      control: (inline) => (
        <SelectField
          label={ecopaField}
          {...inlineLabel(inline, ecopaField)}
          value={ecopaLinked === undefined ? undefined : ecopaLinked ? "true" : "false"}
          allLabel={t`All accounts`}
          options={[
            { value: "true", label: t`Linked to Ecopa` },
            { value: "false", label: t`Not linked` },
          ]}
          onChange={(value) =>
            list.setFilters({ ecopa_linked: value === undefined ? undefined : value === "true" })
          }
        />
      ),
    },
  ];
  return (
    <>
      <FilterBar
        label={t`Filter users`}
        search={<ListSearchBox q={q} placeholder={t`Name or email`} />}
        fields={fields}
        onClear={() => list.clearFilters(userFieldKeys)}
      />
      <DivisionLookupError lookup={divisions} />
    </>
  );
}
