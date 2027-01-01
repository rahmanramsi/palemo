import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";
import { ChevronDownIcon, FolderKanbanIcon, GaugeIcon } from "lucide-react";
import { Suspense, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldTitle } from "@/components/ui/field";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { FormField } from "@/shared/forms/form-field";
import type { DivisionOption } from "@/shared/lookups/divisions";
import { DivisionSelectControl } from "@/shared/pickers/division-select";
import { lazyWithRetry } from "@/shared/lib/lazy";
import type { TaskParent } from "@/shared/tasks/task-parent";
import type { LinkedTaskParent } from "@/shared/tasks/task-parent-options";

const TaskParentPopup = lazyWithRetry(() => import("@/shared/tasks/task-parent-popup"));

export function LinkedParentField({
  target,
  divisionName,
}: {
  target: LinkedTaskParent;
  divisionName: string | undefined;
}) {
  const { t } = useLingui();
  const Icon = target.kind === "kpi" ? GaugeIcon : FolderKanbanIcon;
  const kind = target.kind === "kpi" ? t`KPI` : t`Project`;
  return (
    <Field>
      <FieldTitle>{t`KPI or project`}</FieldTitle>
      <p className="flex min-h-9 items-start gap-2 rounded-lg bg-muted px-2.5 py-2 text-sm pointer-coarse:min-h-11 pointer-coarse:items-center">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 [overflow-wrap:anywhere]" dir="auto">
          <span className="sr-only">{kind} </span>
          {target.name}
          {divisionName ? <span className="text-muted-foreground"> · {divisionName}</span> : null}
        </span>
      </p>
      <FieldErrorMessage messages={[]} reserve />
    </Field>
  );
}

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
        <AlertTitle>{t`Not in a division yet`}</AlertTitle>
      </Alert>
    );
  }
  return (
    <FormField choice field={field} label={t`Division`} required>
      {(control) => (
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

export function KpiOrProjectField({
  field,
  divisionId,
}: {
  field: AnyFieldApi;
  divisionId: string;
}) {
  const { t } = useLingui();
  const value = useStore(field.store, (s) => s.value as TaskParent);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const label = t`KPI or project`;
  const Icon = value.kind === "kpi" ? GaugeIcon : FolderKanbanIcon;
  return (
    <FormField choice field={field} label={label}>
      {({ required: _required, ...control }) => (
        <>
          <Button
            {...control}
            ref={triggerRef}
            type="button"
            variant="outline"
            disabled={!divisionId}
            aria-haspopup="dialog"
            aria-expanded={open}
            className="w-full justify-start bg-transparent px-2.5 font-normal max-md:text-base dark:bg-input/30 pointer-coarse:h-11 pointer-coarse:px-2.5"
            onPointerEnter={() => void TaskParentPopup.preload()}
            onFocus={() => void TaskParentPopup.preload()}
            onClick={() => {
              setMounted(true);
              setOpen(true);
            }}
            data-task-part-of=""
          >
            {value.kind === "standalone" ? null : (
              <Icon aria-hidden="true" className="text-muted-foreground" />
            )}
            {value.kind === "standalone" ? (
              <span className="min-w-0 flex-1 truncate text-start text-muted-foreground">{t`None`}</span>
            ) : (
              <span className="min-w-0 flex-1 truncate text-start" dir="auto" title={value.name}>
                <span className="sr-only">{value.kind === "kpi" ? t`KPI` : t`Project`} </span>
                {value.name}
              </span>
            )}
            <ChevronDownIcon aria-hidden="true" className="text-muted-foreground" />
          </Button>
          {mounted ? (
            <Suspense fallback={null}>
              <TaskParentPopup
                open={open}
                onOpenChange={setOpen}
                title={label}
                divisionId={divisionId}
                value={value}
                onPick={field.handleChange}
                triggerRef={triggerRef}
              />
            </Suspense>
          ) : null}
        </>
      )}
    </FormField>
  );
}
