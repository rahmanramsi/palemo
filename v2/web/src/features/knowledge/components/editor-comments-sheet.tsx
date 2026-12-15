import { useLingui } from "@lingui/react/macro";
import { useEffect, type RefObject } from "react";

import type { WordcraftHandle } from "@/features/knowledge/components/wordcraft-editor";
import { CommentList } from "@/features/knowledge/components/comment-list";
import { useEditorComments } from "@/features/knowledge/editor/comments";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PanelSheet } from "@/shared/overlays/panel-sheet";

export default function EditorCommentsSheet({
  title,
  open,
  editorRef,
  onClose,
}: {
  title: string;
  open: boolean;
  editorRef: RefObject<WordcraftHandle | null>;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { comments, error, load, reveal } = useEditorComments(editorRef);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);
  const select = (key: string) => {
    const comment = comments?.find((c) => String(c.id) === key);
    if (!comment) return;
    onClose();
    void reveal(comment);
  };
  let body;
  if (error) {
    body = (
      <ErrorState
        title={t`Comments couldn’t be loaded`}
        error={error}
        onRetry={() => void load()}
      />
    );
  } else if (!comments) {
    body = <LoadingStatus />;
  } else if (comments.length === 0) {
    body = <p className="text-sm text-muted-foreground">{t`No comments`}</p>;
  } else {
    const ordered = [...comments.filter((c) => !c.resolved), ...comments.filter((c) => c.resolved)];
    body = (
      <CommentList
        comments={ordered.map((c) => ({
          key: String(c.id),
          author: c.author,
          date: c.date,
          text: c.text,
          resolved: c.resolved,
          replies: c.replies,
        }))}
        onSelect={select}
      />
    );
  }
  return (
    <PanelSheet open={open} onClose={onClose} title={t`Comments`} description={title}>
      {body}
    </PanelSheet>
  );
}
