import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { SlidersHorizontalIcon } from "lucide-react";
import { useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { roleLabels, statusLabels, statusOptions } from "@/features/users/labels";
import { usersRoute } from "@/features/users/queries";
import { DivisionLookupError } from "@/shared/lookups/division-lookup-error";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectField } from "@/shared/forms/select-field";
import { cn } from "@/shared/lib/utils";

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
  const panelId = useId();
  const moreCount = [status, divisionId, ecopaLinked].filter((v) => v !== undefined).length;
  const [expanded, setExpanded] = useState(moreCount > 0);
  const activeCount = moreCount + (role !== undefined ? 1 : 0) + (q ? 1 : 0);
  const field = "w-full max-sm:order-2 sm:w-56";
  return (
    <FilterLabels hidden>
      <div role="search" aria-label={t`Filter users`} className="grid gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <ListSearchBox
            q={q}
            placeholder={t`Name or email`}
            className="grid w-full gap-1.5 sm:w-80"
          />
          <SelectField
            label={t`Role`}
            value={role}
            allLabel={t`All roles`}
            options={tenantRoles.map((value) => ({ value, label: i18n._(roleLabels[value]) }))}
            onChange={(value) => list.setFilters({ role: value })}
            className={cn(field, "sm:w-48", !expanded && "max-sm:hidden")}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              aria-expanded={expanded}
              aria-controls={panelId}
              aria-label={moreCount > 0 ? t`Filter, ${{ count: moreCount }} active` : undefined}
              onClick={() => setExpanded((v) => !v)}
              className="pointer-coarse:h-11"
            >
              <SlidersHorizontalIcon aria-hidden="true" data-icon="inline-start" />
              {t`Filter`}
              {moreCount > 0 ? (
                <Badge variant="secondary" className="font-numeric tabular-nums">
                  {moreCount}
                </Badge>
              ) : null}
            </Button>
            {activeCount > 0 ? (
              <Button
                type="button"
                variant="ghost"
                className="pointer-coarse:h-11"
                onClick={() => list.clearFilters(userFilterKeys)}
              >
                {t`Clear filters`}
              </Button>
            ) : null}
          </div>
          <div id={panelId} hidden={!expanded} className="contents">
            <div aria-hidden="true" className="h-0 basis-full max-sm:hidden" />
            <SelectField
              label={t`Status`}
              value={status}
              allLabel={t`All statuses`}
              options={statusOptions.map((value) => ({
                value,
                label: i18n._(statusLabels[value]),
              }))}
              onChange={(value) => list.setFilters({ status: value })}
              className={field}
            />
            <DivisionSelectField
              label={t`Division`}
              value={divisionId}
              allLabel={t`All divisions`}
              onValueChange={(value) => list.setFilters({ division_id: value })}
              className={field}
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
              className={field}
            />
          </div>
        </div>
        <DivisionLookupError lookup={divisions} />
      </div>
    </FilterLabels>
  );
}
