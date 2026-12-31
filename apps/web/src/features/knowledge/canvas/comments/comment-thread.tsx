import { useLingui } from "@lingui/react/macro";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CommentThread } from "@/features/knowledge/canvas/comments/comment-queries";
import { RelativeTime } from "@/shared/display/relative-time";

export function Quote({ children }: { children: ReactNode }) {
  return (
    <span className="line-clamp-2 border-l-2 pl-2 text-left text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {children}
    </span>
  );
}

type CommentHandlers = {
  onEdit: (comment: KnowledgeComment) => void;
  onDelete: (comment: KnowledgeComment) => void;
};

function CommentText({
  comment,
  manageable,
  form,
  onEdit,
  onDelete,
  children,
}: CommentHandlers & {
  comment: KnowledgeComment;
  manageable: boolean;
  form: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const { author } = comment;
  const openingForm = useRef(false);
  return (
    <>
      <div className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-sm pointer-coarse:pt-3">
          <span className="font-medium [overflow-wrap:anywhere]">{author}</span>
          {comment.created_at ? (
            <RelativeTime
              timestamp={comment.created_at}
              className="text-xs text-muted-foreground"
            />
          ) : null}
          {comment.edited_at ? (
            <span className="text-xs text-muted-foreground">{t`Edited`}</span>
          ) : null}
        </div>
        {manageable && !form ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t`Actions for comment: ${author}`}
                  className="-my-1 pointer-coarse:my-0 pointer-coarse:size-11"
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
                    onEdit(comment);
                  }}
                >
                  <PencilIcon aria-hidden="true" />
                  {t`Edit comment`}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  openingForm.current = false;
                  onDelete(comment);
                }}
              >
                <Trash2Icon aria-hidden="true" />
                {t`Delete comment`}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {children}
      {form ?? (
        <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{comment.text}</p>
      )}
    </>
  );
}

export function CommentThreadCard({
  thread: { comment, replies },
  attached,
  shown,
  manageable,
  formFor,
  replyForm,
  onGoToText,
  onReply,
  onResolve,
  ...handlers
}: CommentHandlers & {
  thread: CommentThread;
  attached: boolean;
  shown: boolean;
  manageable: boolean;
  formFor: (comment: KnowledgeComment) => ReactNode;
  replyForm: ReactNode;
  onGoToText: (() => void) | undefined;
  onReply: () => void;
  onResolve: () => void;
}) {
  const { t } = useLingui();
  const { author, anchor_text: anchor } = comment;
  return (
    <article
      id={`comment-${comment.id}`}
      data-slot="document-comment"
      data-highlighted={shown || undefined}
      tabIndex={-1}
      aria-label={t`Comment: ${author}`}
      className="grid gap-2 rounded-lg border p-3 outline-none data-highlighted:border-ring data-highlighted:bg-selected"
    >
      <CommentText comment={comment} manageable={manageable} form={formFor(comment)} {...handlers}>
        {anchor && attached && onGoToText ? (
          <button
            type="button"
            aria-label={t`Go to text: ${anchor}`}
            onClick={onGoToText}
            className="-mx-1 flex items-center rounded-md px-1 py-0.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
          >
            <Quote>{anchor}</Quote>
          </button>
        ) : anchor ? (
          <Quote>{anchor}</Quote>
        ) : null}
        {attached ? null : <Badge variant="outline">{t`Text removed`}</Badge>}
      </CommentText>
      {replies.length > 0 ? (
        <ul className="grid gap-3 border-s-2 ps-3">
          {replies.map((reply) => (
            <li key={reply.id} className="grid gap-1">
              <CommentText
                comment={reply}
                manageable={manageable}
                form={formFor(reply)}
                {...handlers}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {replyForm}
      {manageable && !replyForm ? (
        <div className="-mx-1 flex flex-wrap gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-reply={comment.id}
            className="pointer-coarse:h-11"
            onClick={onReply}
          >
            <ReplyIcon aria-hidden="true" data-icon="inline-start" />
            {t`Reply`}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="pointer-coarse:h-11"
            onClick={onResolve}
          >
            {comment.resolved ? (
              <RotateCcwIcon aria-hidden="true" data-icon="inline-start" />
            ) : (
              <CheckIcon aria-hidden="true" data-icon="inline-start" />
            )}
            {comment.resolved ? t`Reopen` : t`Resolve`}
          </Button>
        </div>
      ) : null}
    </article>
  );
}
