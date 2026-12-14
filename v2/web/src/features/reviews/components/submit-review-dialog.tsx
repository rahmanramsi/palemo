// Lazy chunk: confirm "Submit for review" with an optional note for the reviewer (TaskSubmit.notes,
// ≤ 4000). Errors stay in the dialog: 422 task_unassigned / no_eligible_reviewer, 409
// invalid_status_transition / project_closed (the task is reloaded), 412 changed by someone else.
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { isApiError, isConflictError } from "@/api/client";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TASK_REVIEWS_HEADING_ID } from "@/features/reviews/components/task-review-panel";
import { fetchLatestTask, useSubmitForReview } from "@/features/reviews/mutations";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { useFormat } from "@/shared/lib/format";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const NOTES_MAX = 4000;

export default function SubmitReviewDialog({
  task,
  open,
  onOpenChange,
}: {
  task: TaskDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const queryClient = useQueryClient();
  const notesId = useId();
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const { submit, isPending } = useSubmitForReview(task);
  const title = task.title;
  const unchecked = task.checklist_total - task.checklist_done;

  const confirm = () => {
    setError(null);
    const trimmed = notes.trim();
    submit({ notes: trimmed === "" ? null : trimmed, version: task.version })
      .then(() => {
        onOpenChange(false);
        setNotes("");
        // No toast: the result is on screen (W-27, F-r4-069).
        // The submit button is gone now (status `review`): continue at the review history.
        requestAnimationFrame(() => document.getElementById(TASK_REVIEWS_HEADING_ID)?.focus());
      })
      .catch((e: unknown) => {
        setError(e);
        // 409 (status or project changed): show the current task behind the dialog.
        if (isApiError(e) && e.status === 409) void fetchLatestTask(queryClient, task.id);
      });
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
      title={t`Submit “${title}” for review?`}
      // What the API freezes while a review is pending: details and checklist (409
      // task_in_review). Time can still be tracked, so the copy doesn't say "locked" (F-r3-057).
      // One sentence of consequence (W-28, F-r7-024); open checklist items are a label + value fact.
      description={t`Details and checklist can’t be changed while in review.`}
      confirmLabel={t`Submit for review`}
      pending={isPending}
      onConfirm={confirm}
    >
      {unchecked > 0 ? (
        <p className="text-sm">
          <span className="text-muted-foreground">{t`Open checklist items`}</span>{" "}
          <span className="font-numeric font-medium tabular-nums">{format.number(unchecked)}</span>
        </p>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor={notesId}>{t`Note for the reviewer`}</Label>
        <Textarea
          id={notesId}
          size="sm"
          maxLength={NOTES_MAX}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      {error ? (
        <FormErrorAlert
          error={error}
          {...(isConflictError(error)
            ? {
                onLoadLatest: () => {
                  setError(null);
                  void fetchLatestTask(queryClient, task.id);
                },
              }
            : {})}
        />
      ) : null}
    </ConfirmDialog>
  );
}
