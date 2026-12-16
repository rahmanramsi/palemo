import { useLingui } from "@lingui/react/macro";
import { BellIcon, BellOffIcon } from "lucide-react";
import { Suspense, useEffect, useId, useState } from "react";

import { useGetTaskFollow } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskComment } from "@/api/generated/model/taskComment";
import { Button } from "@/components/ui/button";
import {
  useCreateComment,
  useDeleteComment,
  useTaskComments,
  useToggleFollow,
  useUpdateComment,
} from "@/features/collaboration/comment-queries";
import {
  CommentComposer,
  type ComposerDraft,
} from "@/features/collaboration/components/comment-composer";
import { CommentItem } from "@/features/collaboration/components/comment-item";
import { FollowersButton } from "@/features/collaboration/components/task-followers";
import { bodyToDraft } from "@/features/collaboration/mentions";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { DetailSection } from "@/shared/detail/detail-page";
import { lazyWithRetry } from "@/shared/lib/lazy";

const ConfirmDialog = lazyWithRetry(() => import("@/shared/overlays/confirm-dialog"));

const DRAFT_PREFIX = "palemo-comment-draft:";
const HIGHLIGHT_MS = 2400;
const emptyDraft: ComposerDraft = { text: "", picked: [] };
const focusedOnce = new Set<string>();

function readDraft(taskId: string): ComposerDraft {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_PREFIX + taskId);
    if (!raw) return emptyDraft;
    const value = JSON.parse(raw) as Partial<ComposerDraft>;
    const text = typeof value.text === "string" ? value.text : "";
    const picked = Array.isArray(value.picked)
      ? value.picked.filter(
          (p): p is { id: string; name: string } =>
            typeof p?.id === "string" && typeof p?.name === "string",
        )
      : [];
    return { text, picked };
  } catch {
    return emptyDraft;
  }
}

function writeDraft(taskId: string, draft: ComposerDraft) {
  try {
    if (draft.text.trim() === "") window.sessionStorage.removeItem(DRAFT_PREFIX + taskId);
    else window.sessionStorage.setItem(DRAFT_PREFIX + taskId, JSON.stringify(draft));
  } catch {}
}

export default function TaskComments({
  taskId,
  focusCommentId,
}: {
  taskId: string;
  focusCommentId?: string | undefined;
}) {
  const { t } = useLingui();
  const headingId = useId();
  const query = useTaskComments(taskId);
  const comments = flattenPages(query.data);
  const canComment = query.data?.pages[0]?.can_comment ?? false;
  const [draft, setDraft] = useState<ComposerDraft>(() => readDraft(taskId));
  const [editing, setEditing] = useState<{ id: string; draft: ComposerDraft } | null>(null);
  const [deleting, setDeleting] = useState<TaskComment | null>(null);
  const create = useCreateComment(taskId);
  const update = useUpdateComment(taskId);
  const remove = useDeleteComment(taskId);
  const showError = useActionErrorToast();
  const loaded = query.data !== undefined;
  const focusFound = focusCommentId !== undefined && comments.some((c) => c.id === focusCommentId);

  useEffect(() => {
    if (!loaded || !focusFound || !focusCommentId || focusedOnce.has(focusCommentId)) return;
    const element = document.getElementById(`comment-${focusCommentId}`);
    if (!element) return;
    element.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
    element.dataset["highlighted"] = "";
    const timer = setTimeout(() => {
      focusedOnce.add(focusCommentId);
      delete element.dataset["highlighted"];
    }, HIGHLIGHT_MS);
    return () => {
      clearTimeout(timer);
      delete element.dataset["highlighted"];
    };
  }, [loaded, focusFound, focusCommentId]);

  const changeDraft = (next: ComposerDraft) => {
    setDraft(next);
    writeDraft(taskId, next);
  };

  let list;
  if (query.error) {
    list = (
      <ErrorState
        title={t`Comments couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (!loaded) {
    list = <LoadingStatus />;
  } else if (comments.length === 0) {
    list = <p className="text-sm text-muted-foreground">{t`No comments`}</p>;
  } else {
    list = (
      <div>
        <ol className="grid gap-1" data-slot="task-comment-list">
          {comments.map((comment) => (
            <li key={comment.id}>
              <CommentItem
                comment={comment}
                onEdit={() =>
                  setEditing({
                    id: comment.id,
                    draft: bodyToDraft(comment.body, comment.mentions, t`Unknown person`),
                  })
                }
                onDelete={() => setDeleting(comment)}
                editor={
                  editing?.id === comment.id ? (
                    <CommentComposer
                      taskId={taskId}
                      label={t`Edit comment`}
                      submitLabel={t`Save`}
                      autoFocus
                      draft={editing.draft}
                      onDraftChange={(next) => setEditing({ id: comment.id, draft: next })}
                      onCancel={() => setEditing(null)}
                      onSubmit={async (body) => {
                        await update(comment, body);
                        setEditing(null);
                      }}
                    />
                  ) : undefined
                }
              />
            </li>
          ))}
        </ol>
        <LoadMoreButton
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          fetchNextPage={query.fetchNextPage}
        >
          {t`Load newer comments`}
        </LoadMoreButton>
      </div>
    );
  }

  return (
    <DetailSection id={headingId} title={t`Comments`} action={
        <span className="inline-flex items-center gap-1">
          <FollowersButton taskId={taskId} />
          <FollowButton taskId={taskId} />
        </span>
      }
    >
      {list}
      {canComment ? (
        <CommentComposer
          taskId={taskId}
          label={t`Comment`}
          submitLabel={t`Comment`}
          draft={draft}
          onDraftChange={changeDraft}
          onSubmit={async (body) => {
            await create(body);
            changeDraft(emptyDraft);
          }}
        />
      ) : null}
      {deleting ? (
        <Suspense fallback={null}>
          <ConfirmDialog
            open
            onOpenChange={(open) => {
              if (!open) setDeleting(null);
            }}
            title={t`Delete this comment?`}
            confirmLabel={t`Delete`}
            destructive
            pending={remove.isPending}
            onConfirm={() =>
              remove.mutate(deleting, {
                onSuccess: () => setDeleting(null),
                onError: (error) => {
                  setDeleting(null);
                  showError(error, () => query.refetch());
                },
              })
            }
          />
        </Suspense>
      ) : null}
    </DetailSection>
  );
}

function FollowButton({ taskId }: { taskId: string }) {
  const { t } = useLingui();
  const follow = useGetTaskFollow(taskId);
  const toggle = useToggleFollow(taskId);
  const showError = useActionErrorToast();
  if (!follow.data) return null;
  const following = follow.data.following;
  const Icon = following ? BellOffIcon : BellIcon;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-disabled={toggle.isPending || undefined}
      onClick={() => {
        if (toggle.isPending) return;
        toggle.mutate(!following, {
          onError: (error) => showError(error, () => follow.refetch()),
        });
      }}
    >
      <Icon aria-hidden="true" data-icon="inline-start" />
      {following ? t`Unfollow` : t`Follow`}
    </Button>
  );
}
