import { useLingui } from "@lingui/react/macro";
import { useId, useState } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { toast } from "@/components/ui/toast-manager";
import {
  isNoteTooLong,
  noteOrNull,
  ReviewNoteField,
} from "@/features/reviews/components/review-note-field";
import { useDecide } from "@/features/reviews/mutations";
import type { NotedDecision } from "@/features/tasks/board/board-model";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export default function BoardDecisionDialog({
  task,
  reviewId,
  decision,
  onClose,
}: {
  task: TaskDetail;
  reviewId: string;
  decision: NotedDecision;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const notesId = useId();
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [notesMissing, setNotesMissing] = useState(false);
  const title = task.title;
  const { decide } = useDecide(task, reviewId);

  const confirm = () => {
    const note = noteOrNull(notes);
    const isMissing = note === null;
    if (isMissing || isNoteTooLong(notes)) {
      setNotesMissing(isMissing);
      document.getElementById(notesId)?.focus();
      return;
    }
    const doneText =
      decision === "reject" ? t`Rejected “${title}”` : t`Revision requested for “${title}”`;
    setError(null);
    setNotesMissing(false);
    setPending(true);
    decide({ decision, notes: note })
      .then(() => {
        toast.add({ type: "success", title: doneText });
        onClose();
      })
      .catch((e: unknown) => setError(e))
      .finally(() => setPending(false));
  };

  const heading =
    decision === "reject" ? t`Reject “${title}”?` : t`Request revision of “${title}”?`;
  const label = decision === "reject" ? t`Reject task` : t`Request revision`;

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
      <ReviewNoteField
        id={notesId}
        label={t`Notes for the PIC`}
        value={notes}
        required
        missing={notesMissing}
        readOnly={pending}
        onChange={(next) => {
          setNotes(next);
          setNotesMissing(false);
        }}
      />
      {error ? <FormErrorAlert error={error} /> : null}
    </ConfirmDialog>
  );
}
