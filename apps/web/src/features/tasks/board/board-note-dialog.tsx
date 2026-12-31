import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { getGetReviewQueryKey, updateReviewNotes } from "@/api/generated/endpoints/reviews/reviews";
import { toast } from "@/components/ui/toast-manager";
import {
  isNoteTooLong,
  noteOrNull,
  ReviewNoteField,
} from "@/features/reviews/components/review-note-field";
import { fetchLatestTask } from "@/features/tasks/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function BoardNoteDialog({
  taskId,
  taskTitle,
  reviewId,
  onClose,
}: {
  taskId: string;
  taskTitle: string;
  reviewId: string;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const notesId = useId();
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const save = useIdempotentAction((note: string, key) =>
    updateReviewNotes(reviewId, { submit_notes: note }, { "Idempotency-Key": key }),
  );

  const confirm = () => {
    const note = noteOrNull(notes);
    if (note === null || isNoteTooLong(note)) {
      document.getElementById(notesId)?.focus();
      return;
    }
    const savedText = t`Note added`;
    setError(null);
    setPending(true);
    save(note)
      .then(() => {
        toast.add({ type: "success", title: savedText });
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetReviewQueryKey(reviewId) }),
          fetchLatestTask(queryClient, taskId),
        ]);
        onClose();
      })
      .catch((e: unknown) => setError(e))
      .finally(() => setPending(false));
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t`Note for the reviewer of “${taskTitle}”`}
      confirmLabel={t`Save note`}
      pending={pending}
      onConfirm={confirm}
    >
      <ReviewNoteField
        id={notesId}
        label={t`Note`}
        value={notes}
        required
        readOnly={pending}
        onChange={setNotes}
      />
      {error ? <FormErrorAlert error={error} /> : null}
    </ConfirmDialog>
  );
}
