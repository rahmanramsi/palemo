// Parts of the shared "New task" dialog (lazy chunk only).
import { useLingui } from "@lingui/react/macro";
import type { AnyFieldApi } from "@tanstack/react-form";
import { FolderKanbanIcon, GaugeIcon, InboxIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FormField } from "@/shared/forms/form-field";
import type { DivisionOption } from "@/shared/lookups/divisions";
import { DivisionSelectControl } from "@/shared/pickers/division-select";
import type { TaskParent } from "@/shared/tasks/task-parent";

/** Read-only line saying where the task goes (KPI / project / standalone). */
export function ParentSummary({
  target,
  divisionName,
}: {
  target: TaskParent;
  divisionName: string | undefined;
}) {
  const { t } = useLingui();
  const parent = target.kind === "standalone" ? "" : target.name;
  const Icon =
    target.kind === "kpi" ? GaugeIcon : target.kind === "project" ? FolderKanbanIcon : InboxIcon;
  const label =
    target.kind === "kpi" ? t`KPI` : target.kind === "project" ? t`Project` : t`Standalone task`;
  return (
    <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 [overflow-wrap:anywhere]" dir="auto">
        {parent ? <span className="text-muted-foreground">{label} </span> : label}
        {parent}
        {divisionName ? <span className="text-muted-foreground"> · {divisionName}</span> : null}
      </span>
    </p>
  );
}

/**
 * Division of a standalone task: a select when the user has several, text when only one. The form
 * value is "" until the user picks one; `fallback` (the URL's or the only division) is shown and
 * sent meanwhile.
 */
export function DivisionField({
  field,
  options,
  fallback,
}: {
  field: AnyFieldApi;
  options: DivisionOption[];
  fallback: string;
}) {
  const { t } = useLingui();
  if (options.length === 0) {
    return (
      <Alert>
        <AlertTitle>{t`Not in a division`}</AlertTitle>
        <AlertDescription>{t`Ask an admin to add you to a division or team.`}</AlertDescription>
      </Alert>
    );
  }
  if (options.length === 1) {
    const name = options[0]?.name ?? "";
    return (
      <p className="flex flex-wrap gap-x-1.5 text-sm">
        <span className="text-muted-foreground">{t`Division`}</span>
        <span className="[overflow-wrap:anywhere]">{name}</span>
      </p>
    );
  }
  return (
    <FormField choice field={field} label={t`Division`} required>
      {(control) => (
        // Server search like every other division picker (F-6); the API re-checks the flag.
        <DivisionSelectControl
          {...control}
          permission="can_create_task"
          value={(field.state.value as string) || fallback || undefined}
          placeholder={t`Choose a division`}
          onValueChange={(value) => field.handleChange(value ?? "")}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}
