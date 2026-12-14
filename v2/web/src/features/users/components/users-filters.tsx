import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { roleLabels, roleOptions, statusLabels, statusOptions } from "@/features/users/labels";
import { usersRoute } from "@/features/users/queries";
import { DivisionLookupError } from "@/shared/lookups/division-lookup-error";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { SelectField } from "@/shared/forms/select-field";

/** Filters for the Users list; every value lives in the URL (UX §9.3). */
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
  return (
    <>
      <CollapsibleFilters
        label={t`Filter users`}
        search={
          <ListSearchBox
            q={q}
            placeholder={t`Name or email`}
            className="grid gap-1.5 md:col-span-2 lg:col-span-1"
          />
        }
        activeCount={[role, status, divisionId, ecopaLinked].filter((v) => v !== undefined).length}
        className="md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]"
      >
        <SelectField
          label={t`Role`}
          value={role}
          allLabel={t`All roles`}
          options={roleOptions.map((value) => ({ value, label: i18n._(roleLabels[value]) }))}
          onChange={(value) => list.setFilters({ role: value })}
        />
        <SelectField
          label={t`Status`}
          value={status}
          allLabel={t`All statuses`}
          options={statusOptions.map((value) => ({ value, label: i18n._(statusLabels[value]) }))}
          onChange={(value) => list.setFilters({ status: value })}
        />
        <DivisionSelectField
          label={t`Division`}
          value={divisionId}
          allLabel={t`All divisions`}
          onValueChange={(value) => list.setFilters({ division_id: value })}
        />
        <SelectField
          label={t`Ecopa`}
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
      </CollapsibleFilters>
      {/* The list still loads; without the lookup the division choices are missing. */}
      <DivisionLookupError lookup={divisions} />
    </>
  );
}
