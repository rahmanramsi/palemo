import { useLingui } from "@lingui/react/macro";
import { useId } from "react";

import { Label } from "@/components/ui/label";
import { DateRangeField } from "@/features/audit/components/date-range-field";
import { ProjectTypePicker } from "@/features/dashboard/components/project-type-picker";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { DivisionSelectField } from "@/shared/pickers/division-select";

export function DurationsFilters({
  projectType,
  divisionId,
  from,
  to,
  defaultFrom,
  defaultTo,
  rangeError,
}: {
  projectType: string | undefined;
  divisionId: string | undefined;
  from: string;
  to: string;
  defaultFrom: string;
  defaultTo: string;
  rangeError: string | undefined;
}) {
  const { t } = useLingui();
  const rangeId = useId();
  const errorId = useId();
  const list = useListSearch();

  const setRange = (next: { from: string; to: string }) =>
    list.setFilters({
      from: next.from && next.from !== defaultFrom ? next.from : undefined,
      to: next.to && next.to !== defaultTo ? next.to : undefined,
    });

  const activeCount = [projectType, divisionId, from !== defaultFrom, to !== defaultTo].filter(
    Boolean,
  ).length;
  return (
    <div className="grid gap-3">
      <CollapsibleFilters
        label={t`Filter project durations`}
        activeCount={activeCount}
        className="md:grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,16rem))]"
      >
        <ProjectTypePicker
          value={projectType}
          onValueChange={(next) => list.setFilters({ project_type: next })}
        />
        <DivisionSelectField
          label={t`Division`}
          value={divisionId}
          allLabel={t`All divisions`}
          permission="can_view_dashboard"
          onValueChange={(id) => list.setFilters({ division_id: id })}
        />
        <div className="grid content-start gap-1.5">
          <Label htmlFor={rangeId}>{t`Completion date`}</Label>
          <DateRangeField
            id={rangeId}
            value={{ from, to }}
            onChange={setRange}
            invalid={Boolean(rangeError)}
            describedBy={rangeError ? errorId : undefined}
            title={t`Completion date`}
          />
        </div>
      </CollapsibleFilters>
      {rangeError ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {rangeError}
        </p>
      ) : null}
    </div>
  );
}
