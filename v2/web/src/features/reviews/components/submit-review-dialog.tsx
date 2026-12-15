import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { isApiError, isConflictError } from "@/api/client";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TASK_REVIEWS_HEADING_ID } from "@/features/reviews/components/task-review-panel";
import { fetchLatestTask, useSubmitForReview } from "@/features/reviews/mutations";
import { useReviewerSummary } from "@/features/tasks/components/task-reviewer";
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
  const reviewer = useReviewerSummary(task);

  const confirm = () => {
    setError(null);
    const trimmed = notes.trim();
    submit({ notes: trimmed === "" ? null : trimmed, version: task.version })
      .then(() => {
        onOpenChange(false);
        setNotes("");
        requestAnimationFrame(() => document.getElementById(TASK_REVIEWS_HEADING_ID)?.focus());
      })
      .catch((e: unknown) => {
        setError(e);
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
      description={t`Details and checklist can’t be changed while in review.`}
      confirmLabel={t`Submit for review`}
      pending={isPending}
      onConfirm={confirm}
    >
      <p className="text-sm" data-submit-reviewer="">
        <span className="text-muted-foreground">{t`Reviewer`}</span>{" "}
        <span className="font-medium [overflow-wrap:anywhere]">{reviewer.names}</span>
        {reviewer.source ? (
          <span className="text-muted-foreground"> · {reviewer.source}</span>
        ) : null}
      </p>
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
