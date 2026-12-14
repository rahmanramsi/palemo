// Filters of the project durations screen (J-M4): project type (combobox over GET /project-types),
// division and the completion date range. Defaults (January 1 → today, org time zone) match the
// API's and stay out of the URL.
import { useLingui } from "@lingui/react/macro";
import { useId } from "react";

import { Label } from "@/components/ui/label";
import { ProjectTypePicker } from "@/features/dashboard/components/project-type-picker";
import { CollapsibleFilters } from "@/shared/data-table/collapsible-filters";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { DateField } from "@/shared/pickers/date-field";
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
  const fromId = useId();
  const toId = useId();
  const errorId = useId();
  const list = useListSearch();

  const setDate = (key: "from" | "to", value: string, fallback: string) =>
    list.setFilters({ [key]: value && value !== fallback ? value : undefined });

  // Phones: one "Filters (n)" toggle, so the table starts on the first screen (IA-26, IA-30,
  // F-r4-061: the same pattern as Projects). The range error stays visible outside the panel.
  const activeCount = [projectType, divisionId, from !== defaultFrom, to !== defaultTo].filter(
    Boolean,
  ).length;
  return (
    <div className="grid gap-3">
      <CollapsibleFilters
        label={t`Filter project durations`}
        activeCount={activeCount}
        className="md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto]"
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
          <Label htmlFor={fromId}>{t`Completed from`}</Label>
          <DateField
            id={fromId}
            value={from}
            max={to || undefined}
            aria-invalid={rangeError ? true : undefined}
            aria-describedby={rangeError ? errorId : undefined}
            onValueChange={(v) => setDate("from", v, defaultFrom)}
          />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor={toId}>{t`Completed to`}</Label>
          <DateField
            id={toId}
            value={to}
            min={from || undefined}
            aria-invalid={rangeError ? true : undefined}
            aria-describedby={rangeError ? errorId : undefined}
            onValueChange={(v) => setDate("to", v, defaultTo)}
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
