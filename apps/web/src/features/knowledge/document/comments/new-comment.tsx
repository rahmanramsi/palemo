import { useLingui } from "@lingui/react/macro";

import { toast } from "@/components/ui/toast-manager";
import { CommentForm } from "@/features/knowledge/document/comments/comment-form";
import { Quote } from "@/features/knowledge/document/comments/comment-thread";
import type { DocumentComments } from "@/features/knowledge/document/comments/use-document-comments";

export function NewComment({
  comments,
  quoted,
  placed = true,
  onCancel,
  onAdded,
}: {
  comments: DocumentComments;
  quoted: boolean;
  placed?: boolean;
  onCancel?: () => void;
  onAdded?: (id: string) => void;
}) {
  const { t } = useLingui();
  const { draft } = comments;
  if (!draft) return null;
  return (
    <section
      aria-label={t`New comment`}
      className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-ring bg-background p-3"
    >
      {quoted ? <Quote>{draft.anchor}</Quote> : null}
      <CommentForm
        key={draft.id}
        autoFocus={placed}
        label={t`Comment`}
        submitLabel={t`Send`}
        text={draft.text}
        onTextChange={comments.changeDraft}
        onCancel={() => {
          comments.dropDraft();
          onCancel?.();
          comments.focusText();
        }}
        onSubmit={async (text) => {
          await comments.submitDraft(text);
          toast.add({ type: "success", title: t`Comment added` });
          onAdded?.(draft.id);
          comments.focusCardOfMark(draft.id);
        }}
      />
    </section>
  );
}
