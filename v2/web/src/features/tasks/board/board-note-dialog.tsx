import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { getGetReviewQueryKey, updateReviewNotes } from "@/api/generated/endpoints/reviews/reviews";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { fetchLatestTask } from "@/features/tasks/queries";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

const NOTES_MAX = 4000;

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
    const trimmed = notes.trim();
    if (trimmed === "") {
      document.getElementById(notesId)?.focus();
      return;
    }
    const savedText = t`Note added`;
    setError(null);
    setPending(true);
    save(trimmed)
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
      <div className="grid gap-1.5">
        <Label htmlFor={notesId}>{t`Note`}</Label>
        <Textarea
          id={notesId}
          size="sm"
          maxLength={NOTES_MAX}
          value={notes}
          required
          aria-required
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      {error ? <FormErrorAlert error={error} /> : null}
    </ConfirmDialog>
  );
}
