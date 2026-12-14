// Checklist (J-S4): progress, rows and an "Add checklist item" field. Items come with GET /tasks/{id}.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";

import { isApiError } from "@/api/client";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ChecklistItemRow } from "@/features/tasks/components/checklist-item-row";
import { isClosedStatus } from "@/features/tasks/labels";
import { useTaskAccess } from "@/features/tasks/access";
import { useAddChecklistItem } from "@/features/tasks/mutations";
import {
  CHECKLIST_MAX_ITEMS,
  CHECKLIST_TITLE_MAX,
  checklistTitleSchema,
} from "@/features/tasks/schemas";
import { ProgressBar } from "@/shared/display/progress-bar";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { namedFieldErrorText } from "@/shared/forms/form-field";

function AddItemForm({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { add, isPending } = useAddChecklistItem(task);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const full = task.checklist.length >= CHECKLIST_MAX_ITEMS;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (isPending || full) return;
    const parsed = checklistTitleSchema.safeParse(title);
    if (!parsed.success) {
      const tooLong = title.trim().length > CHECKLIST_TITLE_MAX;
      setError(
        tooLong
          ? t`Shorten the checklist item to ${CHECKLIST_TITLE_MAX} characters`
          : t`Enter a checklist item`,
      );
      inputRef.current?.focus();
      return;
    }
    add(parsed.data)
      .then(() => {
        setTitle("");
        inputRef.current?.focus();
      })
      .catch((err: unknown) => {
        const fieldError = isApiError(err)
          ? err.errors.find((fe) => fe.field === "title")
          : undefined;
        setError(fieldError ? namedFieldErrorText(i18n, fieldError) : i18n._(problemMessage(err)));
      });
  };

  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <form noValidate onSubmit={submit}>
      {/* The standard Field wrapper, so the error looks like every other form's (F-8, F-r8-045). */}
      <Field data-invalid={error ? true : undefined} data-disabled={full || undefined}>
        <FieldLabel htmlFor={`${id}-title`}>{t`New checklist item`}</FieldLabel>
        <div className="flex flex-wrap gap-2">
          <Input
            className="min-w-40 flex-1"
            ref={inputRef}
            id={`${id}-title`}
            value={title}
            maxLength={CHECKLIST_TITLE_MAX}
            autoComplete="off"
            disabled={full}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${errorId} ${hintId}` : hintId}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
          />
          <Button
            type="submit"
            variant="outline"
            aria-disabled={isPending || full || undefined}
            className="shrink-0 pointer-coarse:h-11"
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {isPending ? t`Adding…` : t`Add checklist item`}
          </Button>
        </div>
        <p id={hintId} className="text-sm text-muted-foreground">
          {full ? t`Maximum of 200 items reached` : null}
        </p>
        {/* After the hint, like every FormField (F-8, IA-28). */}
        {error ? <FieldErrorMessage id={errorId} messages={[error]} alert /> : null}
      </Field>
    </form>
  );
}

export function TaskChecklist({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const access = useTaskAccess(task);
  const readOnly = isClosedStatus(task.status) || !access.canManageChecklist;
  const total = task.checklist.length;
  const done = task.checklist.filter((i) => i.done).length;
  const items = [...task.checklist].sort((a, b) => a.position - b.position);
  return (
    <section aria-labelledby="task-checklist-heading" className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="task-checklist-heading" className="font-heading text-lg font-semibold">
          {t`Checklist`}
        </h2>
        {total > 0 ? (
          <p className="font-numeric text-sm text-muted-foreground tabular-nums">
            {t`${done} of ${total} done`}
          </p>
        ) : null}
      </div>
      {total > 0 ? (
        <ProgressBar value={(done / total) * 100} label={t`Checklist progress`} showValue={false} />
      ) : null}
      {total > 0 ? (
        <ul className="divide-y">
          {items.map((item) => (
            <ChecklistItemRow key={item.id} task={task} item={item} readOnly={readOnly} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t`No checklist items yet`}</p>
      )}
      {readOnly ? null : <AddItemForm task={task} />}
    </section>
  );
}
