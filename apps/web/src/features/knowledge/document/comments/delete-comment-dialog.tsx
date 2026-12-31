import { Plural, useLingui } from "@lingui/react/macro";
import { useRef, useState } from "react";

import { cardOf } from "@/features/knowledge/document/comments/comment-focus";
import type { CommentWriting } from "@/features/knowledge/document/comments/use-comment-writing";
import type { DocumentComments } from "@/features/knowledge/document/comments/use-document-comments";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

export function DeleteCommentDialog({
  comments,
  writing,
}: {
  comments: DocumentComments;
  writing: CommentWriting;
}) {
  const { t } = useLingui();
  const showError = useActionErrorToast();
  const removed = useRef(false);
  const [pending, setPending] = useState(false);
  const { deleting, askDelete } = writing;
  const [kept, setKept] = useState(deleting);
  if (deleting && deleting !== kept) setKept(deleting);
  const replies =
    comments.threads?.find(({ comment }) => comment.id === kept?.id)?.replies.length ?? 0;

  const remove = async () => {
    if (!deleting) return;
    setPending(true);
    try {
      await comments.actions.remove(deleting);
      removed.current = true;
    } catch (error) {
      showError(error, comments.query.refetch);
    } finally {
      setPending(false);
      askDelete(null);
    }
  };

  return (
    <ConfirmDialog
      open={deleting !== null}
      onOpenChange={(open) => {
        if (!open && !pending) askDelete(null);
      }}
      title={
        replies > 0 ? (
          <Plural
            value={replies}
            one="Delete this comment and # reply?"
            other="Delete this comment and # replies?"
          />
        ) : (
          t`Delete this comment?`
        )
      }
      confirmLabel={t`Delete`}
      destructive
      finalFocus={() => {
        if (!removed.current) return true;
        removed.current = false;
        const parent = kept?.parent_id;
        return (parent ? cardOf(parent) : null) ?? comments.placeWithoutCard() ?? true;
      }}
      pending={pending}
      onConfirm={() => void remove()}
    />
  );
}
