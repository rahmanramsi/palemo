// One checklist row (UX §7.2): ≥ 44 px, the tick saves at once (optimistic), rename inline
// (Enter saves, Escape cancels), delete with a labelled icon button and an "Undo" toast (W-27,
// F-r4-015). All keyboard reachable.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, PencilIcon, Trash2Icon, XIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { isApiError } from "@/api/client";
import type { ChecklistItem } from "@/api/generated/model/checklistItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import {
  restoreChecklistItem,
  useDeleteChecklistItemAction,
  usePatchChecklistItem,
} from "@/features/tasks/mutations";
import { fetchLatestTask } from "@/features/tasks/queries";
import { CHECKLIST_TITLE_MAX, checklistTitleSchema } from "@/features/tasks/schemas";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { cn } from "@/shared/lib/utils";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { namedFieldErrorText } from "@/shared/forms/form-field";

export function ChecklistItemRow({
  task,
  item,
  readOnly,
}: {
  task: TaskDetail;
  item: ChecklistItem;
  readOnly: boolean;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const id = useId();
  const { patch, isPending } = usePatchChecklistItem(task);
  const del = useDeleteChecklistItemAction(task);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.title);
  const [renameError, setRenameError] = useState<string | null>(null);
  const busy = isPending || del.isPending;
  const showError = useActionErrorToast();
  // Ticks are sent one after another per row (never in parallel, never dropped); each uses the
  // newest version this tab knows (mutations.ts), so quick ticks never conflict (F-r5-036).
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  // 412: changed elsewhere; "Reload" loads the task so the next action uses the current versions.
  const fail = (e: unknown) => showError(e, () => fetchLatestTask(queryClient, task.id));

  // Deleted: a short fact + Undo (W-27), long enough to read and reach (8 s).
  // Undo is one-shot: the toast closes on the first click and a flag drops any repeat; the
  // Idempotency-Key is made once here, so even a retry cannot create the item twice.
  const undoToast = () => {
    const idempotencyKey = crypto.randomUUID();
    let restoring = false;
    const toastId = toast.add({
      type: "success",
      title: t`Checklist item deleted`,
      timeout: 8000,
      actionProps: {
        children: t`Undo`,
        onClick: () => {
          if (restoring) return;
          restoring = true;
          toast.close(toastId);
          restoreChecklistItem(queryClient, task, item, idempotencyKey).catch((e: unknown) => {
            restoring = false;
            toast.add({ type: "error", title: i18n._(problemMessage(e)) });
          });
        },
      },
    });
  };

  const toggle = (done: boolean) => {
    if (del.isPending) return;
    queue.current = queue.current.then(() => patch({ item, data: { done } }).catch(fail));
  };

  const saveRename = () => {
    const parsed = checklistTitleSchema.safeParse(draft);
    if (!parsed.success) {
      const tooLong = draft.trim().length > CHECKLIST_TITLE_MAX;
      setRenameError(
        tooLong
          ? t`Shorten the checklist item to ${CHECKLIST_TITLE_MAX} characters`
          : t`Enter a checklist item`,
      );
      return;
    }
    if (parsed.data === item.title) {
      setEditing(false);
      return;
    }
    patch({ item, data: { title: parsed.data } })
      .then(() => setEditing(false))
      .catch((e: unknown) => {
        const fieldError = isApiError(e) ? e.errors.find((fe) => fe.field === "title") : undefined;
        if (fieldError) setRenameError(namedFieldErrorText(i18n, fieldError));
        else fail(e);
      });
  };

  if (editing) {
    const errorId = `${id}-error`;
    return (
      <li className="grid gap-1 py-2">
        <div className="flex items-center gap-2">
          <label htmlFor={`${id}-title`} className="sr-only">
            {t`Checklist item`}
          </label>
          <Input
            id={`${id}-title`}
            autoFocus
            value={draft}
            maxLength={CHECKLIST_TITLE_MAX}
            aria-invalid={renameError ? true : undefined}
            aria-describedby={renameError ? errorId : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              setRenameError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveRename();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
              }
            }}
          />
          <Button
            type="button"
            size="icon"
            aria-label={t`Save item`}
            aria-disabled={busy || undefined}
            onClick={() => !busy && saveRename()}
            className="pointer-coarse:size-11"
          >
            <CheckIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t`Cancel`}
            onClick={() => setEditing(false)}
            className="pointer-coarse:size-11"
          >
            <XIcon aria-hidden="true" />
          </Button>
        </div>
        {renameError ? <FieldErrorMessage id={errorId} messages={[renameError]} /> : null}
      </li>
    );
  }

  const title = item.title;
  return (
    <li className="flex min-h-11 items-center gap-1" aria-busy={busy || undefined}>
      <label
        htmlFor={`${id}-done`}
        className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2"
      >
        <Checkbox
          id={`${id}-done`}
          checked={item.done}
          disabled={readOnly}
          onCheckedChange={(checked) => toggle(checked)}
        />
        <span
          className={cn(
            "min-w-0 text-sm [overflow-wrap:anywhere]",
            item.done ? "text-muted-foreground line-through" : null,
          )}
        >
          {title}
        </span>
      </label>
      {readOnly ? null : (
        <>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t`Rename “${title}”`}
            onClick={() => {
              setDraft(item.title);
              setRenameError(null);
              setEditing(true);
            }}
            className="shrink-0 pointer-coarse:size-11"
          >
            <PencilIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={t`Delete “${title}”`}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy) del.remove(item).then(undoToast, fail);
            }}
            className="shrink-0 text-muted-foreground hover:text-destructive pointer-coarse:size-11"
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        </>
      )}
    </li>
  );
}
