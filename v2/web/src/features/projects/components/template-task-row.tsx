// One task of the template builder: title, day offsets, description, checklist and knowledge, plus move and
// remove actions. Field names carry the row index (`tasks[2].title`), matching 422 `errors[].field`.
import { useLingui } from "@lingui/react/macro";
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TemplateChecklistEditor } from "@/features/projects/components/template-checklist-editor";
import { TemplateTaskKnowledge } from "@/features/projects/components/template-task-knowledge";
import { TASK_TITLE_MAX } from "@/features/projects/schemas";
import { TEMPLATE_TASK_DESCRIPTION_MAX } from "@/features/projects/template-schemas";
import type { TemplateForm } from "@/features/projects/use-template-form";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { NumberInput } from "@/shared/forms/number-input";

type OffsetName = "offset_start_days" | "offset_due_days";

export function TemplateTaskRow({
  form,
  index,
  rowKey,
  count,
  onMove,
  onRemove,
}: {
  form: TemplateForm;
  index: number;
  rowKey: string;
  count: number;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useLingui();
  const n = index + 1;

  const offsetField = (name: OffsetName, label: string, description?: string) => (
    <form.Field name={`tasks[${index}].${name}`}>
      {(field) => (
        <FormField field={field} label={label} required {...(description ? { description } : {})}>
          {(control) => (
            // The one numeric field (right-aligned, one width, F-r8-044).
            <NumberInput
              {...control}
              integer
              maxLength={4}
              value={field.state.value}
              onValueChange={field.handleChange}
              onBlur={field.handleBlur}
            />
          )}
        </FormField>
      )}
    </form.Field>
  );

  return (
    <li data-task-row={rowKey} className="rounded-xl border bg-card p-4">
      <fieldset className="grid gap-4">
        <legend className="sr-only">{t`Task ${n}`}</legend>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 aria-hidden="true" className="font-heading text-base font-semibold">
            {t`Task ${n}`}
          </h3>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="pointer-coarse:size-11"
              data-action="up"
              aria-label={t`Move task ${n} up`}
              disabled={index === 0}
              onClick={() => onMove(index, index - 1)}
            >
              <ArrowUpIcon aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="pointer-coarse:size-11"
              data-action="down"
              aria-label={t`Move task ${n} down`}
              disabled={index === count - 1}
              onClick={() => onMove(index, index + 1)}
            >
              <ArrowDownIcon aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive pointer-coarse:size-11"
              aria-label={t`Remove task ${n}`}
              onClick={() => onRemove(index)}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          </div>
        </div>

        <form.Field name={`tasks[${index}].title`}>
          {(field) => (
            <FormField field={field} label={t`Title`} required>
              {(control) => (
                <Input
                  {...control}
                  data-task-title=""
                  autoComplete="off"
                  maxLength={TASK_TITLE_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Same labels as the audit diff (W-15); the day-0 rule is once, in the section note. */}
          {offsetField("offset_start_days", t`Start day`)}
          {offsetField("offset_due_days", t`Due day`, t`On or after the start day`)}
        </div>

        <form.Field name={`tasks[${index}].description`}>
          {(field) => (
            <FormField
              field={field}
              label={t`Description`}
              description={<LengthCounter field={field} max={TEMPLATE_TASK_DESCRIPTION_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  size="sm"
                  maxLength={TEMPLATE_TASK_DESCRIPTION_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>

        <TemplateChecklistEditor form={form} taskIndex={index} taskKey={rowKey} taskNumber={n} />

        <TemplateTaskKnowledge form={form} index={index} />
      </fieldset>
    </li>
  );
}
