import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { BellIcon, BellOffIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { isApiError } from "@/api/client";
import { getGetTaskQueryKey, useGetTaskFollow } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskComment } from "@/api/generated/model/taskComment";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import {
  draftAfterFailedSend,
  emptyDraft,
  readDraft,
  writeDraft,
} from "@/features/collaboration/comment-draft";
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
import {
  CONVERSATION_HEADING_ID,
  conversationOf,
  type ConversationEntry,
} from "@/features/collaboration/conversation";
import { DecisionEvent, SubmissionEvent } from "@/features/reviews/components/review-event";
import { useTaskUploads } from "@/features/tasks/attachments/task-uploads";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { DetailSection } from "@/shared/detail/detail-section";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";
import { DiscardChangesGuard, useDiscardOnCancel } from "@/shared/overlays/discard-guard";
import { useReportUnsavedText } from "@/shared/overlays/unsaved-text";
import { UploadEntryList } from "@/shared/uploads/upload-parts";

const ConfirmDialog = lazyWithRetry(() => import("@/shared/overlays/confirm-dialog"));

const HIGHLIGHT_MS = 2400;
const MAX_PAGES_TO_FIND_COMMENT = 10;
const entryListClass = "@container grid grid-cols-[minmax(0,1fr)]";
const entryClass =
  "@max-[14rem]:[&_[data-slot=person-time]]:flex-wrap @max-[14rem]:[&_[data-slot=person-time]>span]:sr-only";
type Editing = { id: string; savedText: string; draft: ComposerDraft };
const focusedOnce = new Set<string>();

const isGone = (error: unknown) =>
  isApiError(error) && (error.status === 404 || error.status === 403);

export default function TaskComments({
  task,
  focusCommentId,
  composerSlot,
}: {
  task: TaskDetail;
  focusCommentId?: string | undefined;
  composerSlot: HTMLElement | null;
}) {
  const { t } = useLingui();
  const taskId = task.id;
  const deleted = useTaskDeleted();
  const uploads = useTaskUploads();
  const attach = uploads ? (files: File[]) => uploads.add(files, "comment") : undefined;
  const queue = uploads?.queues.comment;
  const queryClient = useQueryClient();
  const query = useTaskComments(taskId, task.version);
  const comments = (query.data?.pages ?? [])
    .flatMap((page) => page.items.flatMap((item) => (item.comment ? [item.comment] : [])))
    .reverse();
  const canComment = query.data?.pages[0]?.can_comment ?? false;
  const userId = useSession().me?.user.id ?? "";
  const [draft, setDraft] = useState<ComposerDraft>(() => readDraft(userId, taskId));
  const latestDraft = useRef(draft);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [nextEditing, setNextEditing] = useState<Editing | null>(null);
  const isEdited = editing !== null && editing.draft.text !== editing.savedText;
  useReportUnsavedText(isEdited);
  const { onCancel: askToDiscard, cancel: discardRequest } = useDiscardOnCancel(isEdited, () =>
    setEditing(nextEditing),
  );
  const switchEditing = (next: Editing | null) => {
    setNextEditing(next);
    if (isEdited) askToDiscard();
    else setEditing(next);
  };
  const [deleting, setDeleting] = useState<TaskComment | null>(null);
  const create = useCreateComment(taskId);
  const update = useUpdateComment(taskId);
  const remove = useDeleteComment(taskId);
  const showError = useActionErrorToast();
  const loaded = query.data !== undefined;
  const focusFound =
    focusCommentId !== undefined && comments.some((comment) => comment.id === focusCommentId);

  const feedGone = isGone(query.error);
  const checkTask = () => queryClient.invalidateQueries({ queryKey: getGetTaskQueryKey(taskId) });
  useEffect(() => {
    if (feedGone) void queryClient.invalidateQueries({ queryKey: getGetTaskQueryKey(taskId) });
  }, [feedGone, queryClient, taskId]);

  const pagesLoaded = query.data?.pages.length ?? 0;
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  const searchesOlder =
    focusCommentId !== undefined &&
    !focusFound &&
    hasNextPage &&
    !isFetchingNextPage &&
    !isError &&
    pagesLoaded < MAX_PAGES_TO_FIND_COMMENT;
  useEffect(() => {
    if (searchesOlder) void fetchNextPage();
  }, [searchesOlder, fetchNextPage]);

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
    latestDraft.current = next;
    setDraft(next);
    writeDraft(userId, taskId, next);
  };

  const commentRow = (comment: TaskComment) => (
    <CommentItem
      comment={comment}
      locked={deleted}
      onEdit={() =>
        switchEditing({
          id: comment.id,
          savedText: comment.body,
          draft: { text: comment.body, picked: comment.mentions },
        })
      }
      onDelete={() => setDeleting(comment)}
      editor={
        editing?.id === comment.id ? (
          <CommentComposer
            taskId={taskId}
            locked={deleted}
            label={t`Edit comment`}
            submitLabel={t`Save`}
            autoFocus
            onFiles={attach}
            draft={editing.draft}
            onDraftChange={(next) => setEditing({ ...editing, draft: next })}
            onCancel={() => switchEditing(null)}
            onSubmit={async (body) => {
              await update(comment, body);
              setEditing(null);
            }}
          />
        ) : undefined
      }
    />
  );

  const entries = conversationOf({
    comments,
    reviews: task.reviews,
    hasOlderComments: hasNextPage,
  });
  const entryRow = (entry: ConversationEntry) =>
    entry.kind === "comment" ? (
      <li key={entry.comment.id} className={entryClass}>
        {commentRow(entry.comment)}
      </li>
    ) : (
      <li key={`${entry.kind}-${entry.review.id}`} className={entryClass}>
        {entry.kind === "submission" ? (
          <SubmissionEvent task={task} review={entry.review} />
        ) : (
          <DecisionEvent review={entry.review} at={entry.at} />
        )}
      </li>
    );

  let list;
  if (query.error && !loaded) {
    list = (
      <>
        <ErrorState
          title={t`Comments couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
        {entries.length > 0 ? <ol className={entryListClass}>{entries.map(entryRow)}</ol> : null}
      </>
    );
  } else if (!loaded) {
    list = <LoadingStatus />;
  } else {
    list = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {hasNextPage ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-auto min-h-7 w-fit max-w-full py-1 text-start whitespace-normal text-muted-foreground pointer-coarse:min-h-11"
            aria-disabled={isFetchingNextPage || undefined}
            onClick={() => {
              if (!isFetchingNextPage) void fetchNextPage();
            }}
          >
            {t`Show older comments`}
          </Button>
        ) : null}
        <ol className={entryListClass} data-slot="task-conversation">
          {entries.map(entryRow)}
        </ol>
      </div>
    );
  }

  return (
    <DetailSection
      id={CONVERSATION_HEADING_ID}
      title={t`Conversation`}
      action={
        deleted ? null : (
          <span className="flex min-w-0 flex-wrap items-center gap-1">
            <FollowButton taskId={taskId} />
            <FollowersButton taskId={taskId} />
          </span>
        )
      }
    >
      {list}
      {canComment && composerSlot
        ? createPortal(
            <CommentComposer
              inline
              locked={deleted}
              taskId={taskId}
              label={t`Comment`}
              submitLabel={t`Comment`}
              onFiles={attach}
              uploads={
                queue && queue.entries.length > 0 ? (
                  <div className="flex max-h-40 flex-col-reverse overflow-y-auto overscroll-contain bg-background">
                    <UploadEntryList
                      entries={queue.entries}
                      rules={uploads.rules}
                      onRetry={queue.retry}
                      onRemove={queue.remove}
                    />
                  </div>
                ) : null
              }
              draft={draft}
              onDraftChange={changeDraft}
              onSubmit={async (body) => {
                const sent = { ...latestDraft.current, text: body };
                changeDraft(emptyDraft);
                await create(body).catch((error: unknown) => {
                  changeDraft(draftAfterFailedSend(sent, latestDraft.current));
                  if (isGone(error)) void checkTask();
                  throw error;
                });
              }}
            />,
            composerSlot,
          )
        : null}
      {composerSlot && !canComment && (loaded || query.error)
        ? createPortal(<span hidden />, composerSlot)
        : null}
      <DiscardChangesGuard dirty={false} cancel={discardRequest} />
      {deleting && !deleted ? (
        <Suspense fallback={null}>
          <ConfirmDialog
            open
            onOpenChange={(open) => {
              if (!open) setDeleting(null);
            }}
            title={t`Delete this comment?`}
            confirmLabel={t`Delete comment`}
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
  if (follow.error && !follow.data) return null;
  const following = follow.data?.following ?? false;
  const Icon = following ? BellOffIcon : BellIcon;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("text-muted-foreground pointer-coarse:h-11", !follow.data && "invisible")}
      aria-disabled={toggle.isPending || undefined}
      onClick={() => {
        if (toggle.isPending || !follow.data) return;
        toggle.mutate(!following, {
          onError: (error) => showError(error, () => follow.refetch()),
        });
      }}
    >
      <Icon aria-hidden="true" data-icon="inline-start" />
      <span className="grid text-start">
        <span className="col-start-1 row-start-1">{following ? t`Unfollow` : t`Follow`}</span>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">
          {following ? t`Follow` : t`Unfollow`}
        </span>
      </span>
    </Button>
  );
}
