import { Plural, Trans } from "@lingui/react/macro";
import { MessageSquareIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { RelativeTime } from "@/shared/display/relative-time";
import { cn } from "@/shared/lib/utils";

export type CommentView = {
  key: string;
  author: string;
  date: string | null;
  text: string;
  resolved: boolean;
  anchor?: string | null | undefined;
  replies?: number | undefined;
};

export function OpenCommentsBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <Badge variant="outline" data-slot="open-comments-badge">
      <MessageSquareIcon aria-hidden="true" />
      <Plural value={count} one="# comment" other="# comments" />
    </Badge>
  );
}

function CommentBody({ comment }: { comment: CommentView }) {
  return (
    <>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-medium [overflow-wrap:anywhere]">{comment.author}</span>
        {comment.date ? (
          <RelativeTime timestamp={comment.date} className="text-muted-foreground" />
        ) : null}
        {comment.resolved ? (
          <Badge variant="secondary">
            <Trans>Resolved</Trans>
          </Badge>
        ) : null}
      </span>
      {comment.anchor ? (
        <span className="line-clamp-2 border-l-2 pl-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {comment.anchor}
        </span>
      ) : null}
      <span className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{comment.text}</span>
      {comment.replies ? (
        <span className="text-xs text-muted-foreground">
          <Plural value={comment.replies} one="# reply" other="# replies" />
        </span>
      ) : null}
    </>
  );
}

export function CommentList({
  comments,
  onSelect,
  footer,
}: {
  comments: readonly CommentView[];
  onSelect?: ((key: string) => void) | undefined;
  footer?: ReactNode;
}) {
  return (
    <div className="grid gap-3">
      <ul className="grid gap-2" data-slot="comment-list">
        {comments.map((comment) => (
          <li key={comment.key}>
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(comment.key)}
                className={cn(
                  "grid w-full gap-1.5 rounded-lg border p-3 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  comment.resolved && "opacity-70",
                )}
              >
                <CommentBody comment={comment} />
              </button>
            ) : (
              <div
                className={cn(
                  "grid gap-1.5 rounded-lg border p-3",
                  comment.resolved && "opacity-70",
                )}
              >
                <CommentBody comment={comment} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {footer}
    </div>
  );
}
