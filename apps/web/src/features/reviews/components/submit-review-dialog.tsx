import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { isApiError, isConflictError } from "@/api/client";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { CONVERSATION_HEADING_ID } from "@/features/collaboration/conversation";
import {
  isNoteTooLong,
  noteOrNull,
  ReviewNoteField,
} from "@/features/reviews/components/review-note-field";
import { fetchLatestTask, useSubmitForReview } from "@/features/reviews/mutations";
import { useReviewerSummary } from "@/features/tasks/components/task-reviewer";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const focusAfterSubmit = () => {
  const target =
    document.getElementById(CONVERSATION_HEADING_ID) ??
    document.querySelector<HTMLElement>("[data-task-status-control]") ??
    document.getElementById(PAGE_HEADING_ID);
  target?.focus();
};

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
  const queryClient = useQueryClient();
  const notesId = useId();
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const { submit, isPending } = useSubmitForReview(task);
  const title = task.title;
  const reviewer = useReviewerSummary(task);

  const confirm = () => {
    if (isNoteTooLong(notes)) {
      document.getElementById(notesId)?.focus();
      return;
    }
    setError(null);
    submit({ notes: noteOrNull(notes), version: task.version })
      .then(() => {
        onOpenChange(false);
        setNotes("");
        requestAnimationFrame(focusAfterSubmit);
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
      description={t`Locked during review`}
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
      <ReviewNoteField
        id={notesId}
        label={t`Note for the reviewer`}
        value={notes}
        readOnly={isPending}
        onChange={setNotes}
      />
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
