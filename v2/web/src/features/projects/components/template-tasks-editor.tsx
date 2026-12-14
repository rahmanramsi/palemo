// Ordered task list of the template builder (contract: at most 100 tasks; order = position).
// Add, remove and move up/down; focus follows the moved/added row and a polite live region
// announces the change (UX §8, keyboard + screen reader).
import { Plural, useLingui } from "@lingui/react/macro";
import { useStore } from "@tanstack/react-form";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { HelpPopover } from "@/shared/display/help-popover";
import { FieldErrorText } from "@/features/projects/components/field-error-text";
import { TemplateTaskRow } from "@/features/projects/components/template-task-row";
import {
  emptyTaskRow,
  TEMPLATE_TASKS_MAX,
  templateDuration,
} from "@/features/projects/template-schemas";
import type { TemplateForm } from "@/features/projects/use-template-form";
import { TemplateEndDay } from "@/features/projects/components/template-end-day";

function focusIn(rowKey: string, selector: string) {
  requestAnimationFrame(() => {
    const row = document.querySelector(`[data-task-row="${rowKey}"]`);
    const target = row?.querySelector<HTMLElement>(selector);
    const usable = target && !(target as HTMLButtonElement).disabled ? target : null;
    (usable ?? row?.querySelector<HTMLElement>("[data-task-title]"))?.focus();
  });
}

export function TemplateTasksEditor({ form }: { form: TemplateForm }) {
  const { t } = useLingui();
  const [announcement, setAnnouncement] = useState("");
  // Subscribe to the row keys only, so typing in one task does not re-render the whole list.
  const keyList = useStore(form.store, (s) => s.values.tasks.map((task) => task.key).join("|"));
  const keys = keyList ? keyList.split("|") : [];
  const duration = useStore(form.store, (s) => templateDuration(s.values.tasks));
  const count = keys.length;
  const full = count >= TEMPLATE_TASKS_MAX;

  const add = () => {
    if (full) return;
    const tasks = form.getFieldValue("tasks");
    const row = emptyTaskRow(tasks[tasks.length - 1]);
    form.pushFieldValue("tasks", row);
    focusIn(row.key, "[data-task-title]");
  };
  const move = (from: number, to: number) => {
    const key = keys[from];
    if (key === undefined || to < 0 || to >= count) return;
    form.moveFieldValues("tasks", from, to);
    const position = to + 1;
    setAnnouncement(t`Task moved to position ${position} of ${count}.`);
    focusIn(key, from > to ? "[data-action=up]" : "[data-action=down]");
  };
  const remove = (index: number) => {
    const next = keys[index + 1] ?? keys[index - 1];
    void form.removeFieldValue("tasks", index);
    setAnnouncement(t`Task removed`);
    if (next) focusIn(next, "[data-task-title]");
    else requestAnimationFrame(() => document.getElementById("template-add-task")?.focus());
  };

  return (
    <section aria-labelledby="template-tasks-heading" className="grid gap-4">
      <div className="grid gap-1">
        <h2 id="template-tasks-heading" className="font-heading text-lg font-semibold">
          {t`Tasks`}
        </h2>
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          {t`Day 0 = project start date`}
          <HelpPopover label={t`Days`}>
            {t`Tasks are created in this order, dated from the project’s start date.`}
          </HelpPopover>
        </p>
        <p className="text-sm text-muted-foreground">
          <Plural value={count} one="# of 100 tasks" other="# of 100 tasks" />
          {count > 0 ? (
            <>
              {" · "}
              <TemplateEndDay days={duration} taskCount={count} />
            </>
          ) : null}
        </p>
      </div>
      <form.Field name="tasks" mode="array">
        {(field) => <FieldErrorText field={field} />}
      </form.Field>

      {count === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          {t`No tasks yet`}
        </p>
      ) : (
        <ol className="grid gap-3">
          {keys.map((key, i) => (
            // Keyed by position: field names carry the index (`tasks[i].title`), and the form moves
            // values and field state with moveFieldValues/removeFieldValue.
            <TemplateTaskRow
              key={i}
              form={form}
              index={i}
              rowKey={key}
              count={count}
              onMove={move}
              onRemove={remove}
            />
          ))}
        </ol>
      )}

      <Button
        id="template-add-task"
        type="button"
        variant="outline"
        className="w-fit pointer-coarse:h-11"
        disabled={full}
        onClick={add}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {full ? t`Task limit reached (100)` : t`Add task`}
      </Button>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
