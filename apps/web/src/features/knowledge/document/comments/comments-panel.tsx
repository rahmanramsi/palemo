import { useLingui } from "@lingui/react/macro";
import { useEffect, useState } from "react";

import { CommentThreadCard } from "@/features/knowledge/document/comments/comment-thread";
import { NewComment } from "@/features/knowledge/document/comments/new-comment";
import type { CommentWriting } from "@/features/knowledge/document/comments/use-comment-writing";
import type { DocumentComments } from "@/features/knowledge/document/comments/use-document-comments";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { ViewToggle } from "@/shared/components/view-toggle";

type Tab = "open" | "resolved";

export function CommentsPanel({
  comments,
  writing,
  manageable,
  marksKnown,
  onGoToText,
  onDraftDone,
}: {
  comments: DocumentComments;
  writing: CommentWriting;
  manageable: boolean;
  marksKnown: boolean;
  onGoToText: (id: string) => void;
  onDraftDone: (id: string | null) => void;
}) {
  const { t } = useLingui();
  const { query, threads, shown, marks } = comments;
  const [tab, setTab] = useState<Tab>("open");
  const [seen, setSeen] = useState<string | null>(null);
  const target = threads?.find(({ comment }) => comment.group_id === shown && shown !== null);
  if (seen !== shown && (shown === null || target)) {
    setSeen(shown);
    if (target) setTab(target.comment.resolved ? "resolved" : "open");
  }
  const targetId = target?.comment.id;
  useEffect(() => {
    if (!targetId) return;
    const frame = requestAnimationFrame(() =>
      document.getElementById(`comment-${targetId}`)?.scrollIntoView({ block: "nearest" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [targetId]);

  const draft = (
    <NewComment
      comments={comments}
      quoted
      onCancel={() => onDraftDone(null)}
      onAdded={(id) => onDraftDone(id)}
    />
  );
  if (query.error && !threads) {
    return (
      <>
        {draft}
        <ErrorState
          title={t`Comments couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </>
    );
  }
  if (!threads) {
    return (
      <>
        {draft}
        <SkeletonBlock className="h-9 w-full rounded-lg pointer-coarse:h-11" />
        <SkeletonBlock className="h-28 w-full rounded-lg" />
        <LoadingStatus />
      </>
    );
  }
  const list = threads.filter(({ comment }) => comment.resolved === (tab === "resolved"));
  const openCount = comments.openCount;
  return (
    <>
      {draft}
      <ViewToggle<Tab>
        label={t`Show`}
        value={tab}
        onChange={setTab}
        className="w-full [&>button]:flex-1"
        options={[
          {
            value: "open",
            label: t({ message: "Open", context: "comment status" }),
            count: openCount,
          },
          { value: "resolved", label: t`Resolved`, count: threads.length - openCount },
        ]}
      />
      {list.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">{t`No comments`}</p>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {list.map((thread) => {
            const { id, group_id: groupId, detached } = thread.comment;
            return (
              <li key={id}>
                <CommentThreadCard
                  thread={thread}
                  attached={groupId !== null && (marksKnown ? marks.has(groupId) : !detached)}
                  manageable={manageable}
                  comments={comments}
                  writing={writing}
                  onGoToText={onGoToText}
                />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
