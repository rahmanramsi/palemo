import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { getListMyReviewsQueryKey } from "@/api/generated/endpoints/me/me";
import { decideReview, getGetReviewQueryKey } from "@/api/generated/endpoints/reviews/reviews";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { fetchLatestTask } from "@/features/tasks/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const NOTES_MAX = 4000;

type Decision = "approve" | "request_revision" | "reject";

export default function BoardDecisionDialog({
  task,
  reviewId,
  decision,
  onClose,
}: {
  task: TaskDetail;
  reviewId: string;
  decision: Decision;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const notesId = useId();
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [notesMissing, setNotesMissing] = useState(false);
  const title = task.title;
  const needsNotes = decision !== "approve";
  const decide = useIdempotentAction((note: string | null, key) =>
    decideReview(reviewId, note ? { decision, notes: note } : { decision }, {
      "Idempotency-Key": key,
    }),
  );

  const confirm = () => {
    const trimmed = notes.trim();
    if (needsNotes && trimmed === "") {
      setNotesMissing(true);
      document.getElementById(notesId)?.focus();
      return;
    }
    const doneText =
      decision === "approve"
        ? t`Approved “${title}”`
        : decision === "reject"
          ? t`Rejected “${title}”`
          : t`Revision requested for “${title}”`;
    setError(null);
    setNotesMissing(false);
    setPending(true);
    decide(trimmed === "" ? null : trimmed)
      .then(() => {
        toast.add({ type: "success", title: doneText });
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: getListMyReviewsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetReviewQueryKey(reviewId) }),
          fetchLatestTask(queryClient, task.id),
          invalidateAfterTaskChange(queryClient, task),
        ]);
        onClose();
      })
      .catch((e: unknown) => setError(e))
      .finally(() => setPending(false));
  };

  const heading =
    decision === "approve"
      ? t`Approve “${title}”?`
      : decision === "reject"
        ? t`Reject “${title}”?`
        : t`Request revision of “${title}”?`;
  const label =
    decision === "approve"
      ? t`Approve task`
      : decision === "reject"
        ? t`Reject task`
        : t`Request revision`;

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={heading}
      confirmLabel={label}
      destructive={decision === "reject"}
      pending={pending}
      onConfirm={confirm}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={notesId}>{needsNotes ? t`Notes for the PIC` : t`Note (optional)`}</Label>
        <Textarea
          id={notesId}
          size="sm"
          maxLength={NOTES_MAX}
          value={notes}
          required={needsNotes}
          aria-required={needsNotes || undefined}
          aria-invalid={notesMissing || undefined}
          aria-describedby={notesMissing ? `${notesId}-error` : undefined}
          onChange={(e) => {
            setNotes(e.target.value);
            setNotesMissing(false);
          }}
        />
        {notesMissing ? (
          <p id={`${notesId}-error`} className="text-sm text-destructive">
            {t`Enter notes for the PIC`}
          </p>
        ) : null}
      </div>
      {error ? <FormErrorAlert error={error} /> : null}
    </ConfirmDialog>
  );
}
