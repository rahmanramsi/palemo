import { Plural, useLingui } from "@lingui/react/macro";
import {
  CheckIcon,
  MoreHorizontalIcon,
  PencilIcon,
  ReplyIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";
import { useRef, type ReactNode } from "react";

import type { KnowledgeComment } from "@/api/generated/model/knowledgeComment";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";
import { CommentForm } from "@/features/knowledge/document/comments/comment-form";
import type { CommentThread } from "@/features/knowledge/document/comments/comment-queries";
import type { CommentWriting } from "@/features/knowledge/document/comments/use-comment-writing";
import type { DocumentComments } from "@/features/knowledge/document/comments/use-document-comments";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { PersonTime } from "@/shared/display/person-time";
import { initialsOf } from "@/shared/lib/initials";
import { cn } from "@/shared/lib/utils";

export function Quote({ children }: { children: ReactNode }) {
  return (
    <span className="line-clamp-2 border-s-2 border-mark/60 ps-2 text-start text-[0.8125rem] [overflow-wrap:anywhere] text-muted-foreground">
      {children}
    </span>
  );
}

function CommentText({
  comment,
  comments,
  writing,
  timeBeside = false,
  children,
}: {
  comment: KnowledgeComment;
  comments: DocumentComments;
  writing: CommentWriting;
  timeBeside?: boolean;
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const { author } = comment;
  const openingForm = useRef(false);
  const editing = writing.editOpen(comment);
  const threadId = comment.parent_id ?? comment.id;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <Avatar size="sm" aria-hidden="true">
          <AvatarFallback className="text-[0.625rem]! font-semibold text-foreground">
            {initialsOf(author)}
          </AvatarFallback>
        </Avatar>
        <span className={cn("min-w-0 flex-1", timeBeside ? "flex items-baseline gap-2" : "grid")}>
          <span className="min-w-0 truncate font-medium" title={author}>
            {author}
          </span>
          <span
            className={cn(
              "flex min-w-0 gap-1.5 text-xs text-muted-foreground",
              timeBeside && "ms-auto shrink-0",
            )}
          >
            {comment.edited_at ? <span>{t`Edited`}</span> : null}
            <PersonTime at={comment.created_at} />
          </span>
        </span>
        {(comment.can_edit || comment.can_delete) && !editing ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t`Actions for comment: ${author}`}
                  className="-me-1.5 self-start text-muted-foreground pointer-coarse:size-11"
                />
              }
            >
              <MoreHorizontalIcon aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-44"
              finalFocus={() => (openingForm.current ? false : null)}
            >
              {comment.can_edit ? (
                <DropdownMenuItem
                  onClick={() => {
                    openingForm.current = true;
                    writing.startEdit(comment);
                  }}
                >
                  <PencilIcon aria-hidden="true" />
                  {t`Edit comment`}
                </DropdownMenuItem>
              ) : null}
              {comment.can_delete ? (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    openingForm.current = false;
                    writing.askDelete(comment);
                  }}
                >
                  <Trash2Icon aria-hidden="true" />
                  {t`Delete comment`}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {children}
      {editing ? (
        <CommentForm
          label={t`Edit comment`}
          submitLabel={t`Save`}
          text={writing.editText(comment)}
          onTextChange={(text) => writing.writeEdit(comment.id, text)}
          onCancel={() => {
            writing.endEdit(comment.id);
            comments.focusCard(threadId);
          }}
          onSubmit={async (text) => {
            await comments.actions.edit(comment, text);
            writing.endEdit(comment.id);
            comments.focusCard(threadId);
          }}
        />
      ) : (
        <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{comment.text}</p>
      )}
    </div>
  );
}

export function CommentThreadCard({
  thread: { comment, replies },
  attached,
  inMargin = false,
  canReply,
  comments,
  writing,
  onGoToText,
}: {
  thread: CommentThread;
  attached: boolean;
  inMargin?: boolean;
  canReply: boolean;
  comments: DocumentComments;
  writing: CommentWriting;
  onGoToText?: ((id: string) => void) | undefined;
}) {
  const { t } = useLingui();
  const showError = useActionErrorToast();
  const { author, anchor_text: anchor, group_id: groupId, id, resolved } = comment;
  const shown = groupId !== null && comments.shown === groupId;
  const open = !inMargin || shown;
  const shared = { comments, writing, timeBeside: !inMargin };

  const setResolved = async (next: boolean, byCard = false) => {
    try {
      await comments.actions.setResolved(id, next);
      if (byCard) comments.leaveCard();
      toast.add({
        type: "success",
        title: next ? t`Comment resolved` : t`Comment reopened`,
        ...(next
          ? { actionProps: { children: t`Undo`, onClick: () => void setResolved(false) } }
          : {}),
      });
    } catch (error) {
      showError(error, comments.query.refetch);
    }
  };

  return (
    <article
      id={`comment-${id}`}
      data-slot="document-comment"
      data-comment-thread={groupId ?? undefined}
      tabIndex={-1}
      aria-label={t`Comment: ${author}`}
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border bg-background p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        shown && "border-ring",
      )}
    >
      <CommentText comment={comment} {...shared}>
        {inMargin || !anchor ? null : attached && groupId !== null && onGoToText ? (
          <button
            type="button"
            aria-label={t`Go to text: ${anchor}`}
            onClick={() => onGoToText(groupId)}
            className="-mx-1 flex items-center rounded-md px-1 py-0.5 hover:bg-muted pointer-coarse:min-h-11"
          >
            <Quote>{anchor}</Quote>
          </button>
        ) : (
          <span className="grid justify-items-start gap-1">
            <Quote>{anchor}</Quote>
            {attached ? null : <Badge variant="outline">{t`Text removed`}</Badge>}
          </span>
        )}
      </CommentText>
      {replies.length === 0 ? null : open ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t pt-3">
          {replies.map((reply) => (
            <li key={reply.id}>
              <CommentText comment={reply} {...shared} />
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-xs text-muted-foreground tabular-nums">
          <Plural value={replies.length} one="# reply" other="# replies" />
        </span>
      )}
      {canReply && writing.replyOpen(id) ? (
        <CommentForm
          label={t`Reply`}
          submitLabel={t`Reply`}
          text={writing.replyText(id)}
          onTextChange={(text) => writing.writeReply(id, text)}
          onCancel={() => {
            writing.endReply(id);
            comments.focusCard(id);
          }}
          onSubmit={async (text) => {
            await comments.actions.reply(id, text);
            writing.endReply(id);
            comments.focusCard(id);
          }}
        />
      ) : open && (canReply || comment.can_resolve) ? (
        <div className="-mx-1.5 -mb-1.5 flex flex-wrap gap-1">
          {canReply ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground pointer-coarse:h-11"
              onClick={() => writing.startReply(id)}
            >
              <ReplyIcon aria-hidden="true" data-icon="inline-start" />
              {t`Reply`}
            </Button>
          ) : null}
          {comment.can_resolve ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground pointer-coarse:h-11"
              onClick={() => void setResolved(!resolved, true)}
            >
              {resolved ? (
                <RotateCcwIcon aria-hidden="true" data-icon="inline-start" />
              ) : (
                <CheckIcon aria-hidden="true" data-icon="inline-start" />
              )}
              {resolved ? t`Reopen` : t`Resolve`}
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
