import { Plural, useLingui } from "@lingui/react/macro";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { KnowledgeComment } from "@/api/generated/model/knowledgeComment";
import { toast } from "@/components/ui/toast-manager";
import { CommentForm } from "@/features/knowledge/canvas/comments/comment-form";
import type { CommentThread } from "@/features/knowledge/canvas/comments/comment-queries";
import { CommentThreadCard, Quote } from "@/features/knowledge/canvas/comments/comment-thread";
import { anchorText } from "@/features/knowledge/canvas/comments/passages";
import type { DocumentComments } from "@/features/knowledge/canvas/comments/use-document-comments";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { ViewToggle } from "@/shared/components/view-toggle";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { PanelSheet } from "@/shared/overlays/panel-sheet";

type Shown = "open" | "resolved";
type Texts = Readonly<Record<string, string>>;

function without(texts: Texts, id: string): Texts {
  const { [id]: _, ...rest } = texts;
  return rest;
}

function afterFocusSettles(focus: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(focus));
}

export default function DocumentCommentsSheet({
  title,
  comments,
  open,
  manageable,
  finalFocus,
  onClose,
  onCommented,
  onGoToText,
}: {
  title: string;
  comments: DocumentComments;
  open: boolean;
  manageable: boolean;
  finalFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  onCommented: (groupId: string) => void;
  onGoToText: ((groupId: string) => void) | undefined;
}) {
  const { t } = useLingui();
  const showError = useActionErrorToast();
  const { query, threads, draft, shownThread, actions, groupsInText, reportUnsent } = comments;
  const [shown, setShown] = useState<Shown>("open");
  const [replying, setReplying] = useState<string | null>(null);
  const [replies, setReplies] = useState<Texts>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [edits, setEdits] = useState<Texts>({});
  const [deleting, setDeleting] = useState<KnowledgeComment | null>(null);
  const [removing, setRemoving] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const removed = useRef(false);
  const [threadBefore, setThreadBefore] = useState<string | null>(null);

  const wanted = open ? shownThread : null;
  if (wanted !== threadBefore) {
    setThreadBefore(wanted);
    const thread = threads?.find(({ comment }) => comment.id === wanted);
    if (thread) setShown(thread.comment.resolved ? "resolved" : "open");
  }
  useEffect(() => {
    if (wanted === null) return;
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById(`comment-${wanted}`);
      card?.scrollIntoView({ block: "nearest" });
      card?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [wanted]);

  const replyWaits = (threadId: string) => (replies[threadId] ?? "").trim() !== "";
  const editWaits = ({ id, text }: KnowledgeComment) =>
    edits[id] !== undefined && edits[id].trim() !== text.trim();
  const unsent = (threads ?? []).some(
    ({ comment, replies: answers }) =>
      replyWaits(comment.id) || [comment, ...answers].some(editWaits),
  );
  useEffect(() => reportUnsent(unsent), [unsent, reportUnsent]);

  const isAttached = ({ group_id, detached }: KnowledgeComment) =>
    group_id !== null && (groupsInText ? groupsInText.has(group_id) : !detached);

  const keepFocus = () =>
    afterFocusSettles(() => {
      if (document.activeElement === null || document.activeElement === document.body) {
        list.current?.focus();
      }
    });
  const focusReply = (threadId: string) =>
    afterFocusSettles(() =>
      document.querySelector<HTMLElement>(`[data-reply="${threadId}"]`)?.focus(),
    );

  const focusCard = (threadId: string) => document.getElementById(`comment-${threadId}`)?.focus();
  const hideReply = (threadId: string) => {
    setReplying(null);
    focusReply(threadId);
  };
  const endReply = (threadId: string) => {
    setReplies((all) => without(all, threadId));
    hideReply(threadId);
  };
  const hideEdit = () => {
    setEditing(null);
    keepFocus();
  };
  const endEdit = (commentId: string) => {
    setEdits((all) => without(all, commentId));
    hideEdit();
  };
  const setResolved = async ({ comment }: CommentThread) => {
    try {
      await actions.setResolved(comment.id, !comment.resolved);
      toast.add({
        type: "success",
        title: comment.resolved ? t`Comment reopened` : t`Comment resolved`,
      });
      keepFocus();
    } catch (error) {
      showError(error, comments.query.refetch);
    }
  };
  const remove = async () => {
    if (!deleting) return;
    setRemoving(true);
    try {
      await actions.remove(deleting);
      removed.current = true;
    } catch (error) {
      showError(error, comments.query.refetch);
    } finally {
      setRemoving(false);
      setDeleting(null);
    }
  };

  const editForm = (comment: KnowledgeComment) =>
    editing === comment.id || editWaits(comment) ? (
      <CommentForm
        label={t`Edit comment`}
        submitLabel={t`Save`}
        text={edits[comment.id] ?? comment.text}
        onTextChange={(text) => setEdits((all) => ({ ...all, [comment.id]: text }))}
        onCancel={() => endEdit(comment.id)}
        onEscape={editWaits(comment) ? () => focusCard(comment.parent_id ?? comment.id) : hideEdit}
        onSubmit={async (text) => {
          await actions.edit(comment, text);
          endEdit(comment.id);
        }}
      />
    ) : null;

  const visible = (threads ?? []).filter(
    ({ comment }) => comment.resolved === (shown === "resolved"),
  );
  const resolvedCount = (threads ?? []).filter(({ comment }) => comment.resolved).length;
  const openCount = (threads?.length ?? 0) - resolvedCount;
  const replyCount = threads?.find(({ comment }) => comment.id === deleting?.id)?.replies.length;

  let body;
  if (query.error && !threads) {
    body = (
      <ErrorState
        title={t`Comments couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (!threads) body = <LoadingStatus />;
  else {
    body = (
      <>
        <ViewToggle<Shown>
          label={t`Show`}
          value={shown}
          onChange={setShown}
          className="pointer-coarse:h-12 pointer-coarse:[&>button]:h-11"
          options={[
            {
              value: "open",
              label: t({ message: "Open", context: "comment status" }),
              count: openCount,
            },
            { value: "resolved", label: t`Resolved`, count: resolvedCount },
          ]}
        />
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t`No comments`}</p>
        ) : (
          <ul className="grid gap-2">
            {visible.map((thread) => {
              const { id, group_id: groupId } = thread.comment;
              return (
                <li key={id}>
                  <CommentThreadCard
                    thread={thread}
                    attached={isAttached(thread.comment)}
                    shown={id === shownThread}
                    manageable={manageable}
                    formFor={editForm}
                    onGoToText={
                      onGoToText && groupId !== null ? () => onGoToText(groupId) : undefined
                    }
                    onEdit={(comment) => setEditing(comment.id)}
                    onDelete={(comment) => {
                      removed.current = false;
                      setDeleting(comment);
                    }}
                    onReply={() => setReplying(id)}
                    onResolve={() => void setResolved(thread)}
                    replyForm={
                      replying === id || replyWaits(id) ? (
                        <CommentForm
                          label={t`Reply`}
                          submitLabel={t`Reply`}
                          text={replies[id] ?? ""}
                          onTextChange={(text) => setReplies((all) => ({ ...all, [id]: text }))}
                          onCancel={() => endReply(id)}
                          onEscape={() => (replyWaits(id) ? focusCard(id) : hideReply(id))}
                          onSubmit={async (text) => {
                            await actions.reply(id, text);
                            endReply(id);
                          }}
                        />
                      ) : null
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }

  return (
    <PanelSheet
      open={open}
      onClose={onClose}
      title={t`Comments`}
      description={title}
      finalFocus={finalFocus}
    >
      <div ref={list} tabIndex={-1} className="grid gap-3 p-0.5 outline-none">
        {draft ? (
          <section
            aria-label={t`New comment`}
            className="grid gap-2 rounded-lg border border-ring p-3"
          >
            <Quote>{anchorText(draft.passage)}</Quote>
            <CommentForm
              label={t`Comment`}
              submitLabel={t`Comment`}
              text={draft.text}
              onTextChange={comments.changeDraft}
              onCancel={() => {
                comments.dropDraft();
                onClose();
              }}
              onSubmit={async (text) => {
                await comments.submitDraft(text);
                toast.add({ type: "success", title: t`Comment added` });
                onCommented(draft.groupId);
              }}
            />
          </section>
        ) : null}
        {body}
      </div>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next && !removing) setDeleting(null);
        }}
        title={
          replyCount ? (
            <Plural
              value={replyCount}
              one="Delete this comment and # reply?"
              other="Delete this comment and # replies?"
            />
          ) : (
            t`Delete this comment?`
          )
        }
        confirmLabel={t`Delete`}
        destructive
        finalFocus={() => (removed.current ? list.current : null)}
        pending={removing}
        onConfirm={() => void remove()}
      />
    </PanelSheet>
  );
}
