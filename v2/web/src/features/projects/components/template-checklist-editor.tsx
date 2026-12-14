// Checklist items of one template task (contract: at most 30, each 1..500 characters). Field names
// are `tasks[i].checklist[j]` so 422 errors land on the item.
import { Plural, useLingui } from "@lingui/react/macro";
import { useStore } from "@tanstack/react-form";
import { useId } from "react";
import { PlusIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldErrorText } from "@/features/projects/components/field-error-text";
import { CHECKLIST_ITEM_MAX, TEMPLATE_CHECKLIST_MAX } from "@/features/projects/template-schemas";
import type { TemplateForm } from "@/features/projects/use-template-form";
import { FormField } from "@/shared/forms/form-field";

function focusChecklistItem(taskKey: string, index: number) {
  requestAnimationFrame(() => {
    const row = document.querySelector(`[data-task-row="${taskKey}"]`);
    const inputs = row?.querySelectorAll<HTMLInputElement>("[data-checklist-item]");
    (inputs?.[index] ?? row?.querySelector<HTMLElement>("[data-checklist-add]"))?.focus();
  });
}

export function TemplateChecklistEditor({
  form,
  taskIndex,
  taskKey,
  taskNumber,
}: {
  form: TemplateForm;
  taskIndex: number;
  taskKey: string;
  taskNumber: number;
}) {
  const { t } = useLingui();
  const headingId = useId();
  const count = useStore(form.store, (s) => s.values.tasks[taskIndex]?.checklist.length ?? 0);
  const name = `tasks[${taskIndex}].checklist` as const;
  const full = count >= TEMPLATE_CHECKLIST_MAX;

  const add = (at = count) => {
    if (full) return;
    form.insertFieldValue(name, at, "");
    focusChecklistItem(taskKey, at);
  };
  const remove = (index: number) => {
    void form.removeFieldValue(name, index);
    focusChecklistItem(taskKey, Math.min(index, count - 2));
  };

  return (
    // F-r7-035: "Checklist" is the visible group label; each item shows its number (the inputs' full
    // names, "Task 2, checklist item 3", stay for screen readers). No lone "*" without a label.
    <div role="group" aria-labelledby={headingId} className="grid gap-2">
      <p id={headingId} className="text-sm font-medium">
        {t`Checklist`}{" "}
        <span className="font-normal text-muted-foreground">
          {/* A counter, never "(optional)" (F-17, F-r8-043): no "*" already means not required. */}
          <Plural value={count} one="(# of 30 items)" other="(# of 30 items)" />
        </span>
      </p>
      <form.Field name={name} mode="array">
        {(field) => <FieldErrorText field={field} />}
      </form.Field>
      {count > 0 ? (
        <ol className="grid gap-2">
          {Array.from({ length: count }, (_, j) => (
            <li key={j} className="flex items-start gap-2">
              {/* mt-2: the FormField's gap above the input (its label is screen-reader only). */}
              <span
                aria-hidden="true"
                className="mt-2 flex h-9 w-6 shrink-0 items-center justify-end text-sm text-muted-foreground tabular-nums pointer-coarse:h-11"
              >
                {j + 1}.
              </span>
              <form.Field name={`tasks[${taskIndex}].checklist[${j}]`}>
                {(field) => (
                  <FormField
                    field={field}
                    className="min-w-0 flex-1"
                    label={
                      <span className="sr-only">{t`Task ${taskNumber}, checklist item ${j + 1}`}</span>
                    }
                  >
                    {(control) => (
                      <Input
                        {...control}
                        data-checklist-item=""
                        autoComplete="off"
                        maxLength={CHECKLIST_ITEM_MAX}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(e.target.value)}
                        onBlur={field.handleBlur}
                        enterKeyHint="next"
                        onKeyDown={(e) => {
                          // Enter adds the next item instead of submitting the whole template.
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            add(j + 1);
                          }
                        }}
                      />
                    )}
                  </FormField>
                )}
              </form.Field>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="mt-2 shrink-0 pointer-coarse:size-11"
                aria-label={t`Remove checklist item ${j + 1} of task ${taskNumber}`}
                onClick={() => remove(j)}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit pointer-coarse:h-11"
        data-checklist-add=""
        disabled={full}
        onClick={() => add()}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {full ? t`Checklist is full (30 items)` : t`Add checklist item`}
      </Button>
    </div>
  );
}
