import { useLingui } from "@lingui/react/macro";
import { MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react";

import { useListTaskCommentRevisions } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskComment } from "@/api/generated/model/taskComment";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { commentMarkdown } from "@/features/collaboration/components/comment-text";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PersonTime } from "@/shared/display/person-time";
import { initialsOf } from "@/shared/lib/initials";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { cn } from "@/shared/lib/utils";

export function CommentItem({
  comment,
  locked,
  onEdit,
  onDelete,
  editor,
}: {
  comment: TaskComment;
  locked: boolean;
  onEdit: () => void;
  onDelete: () => void;
  editor?: React.ReactNode;
}) {
  const { t } = useLingui();
  const author = comment.author.name;
  return (
    <article
      id={`comment-${comment.id}`}
      data-slot="task-comment"
      aria-label={t`Comment: ${author}`}
      className={cn(
        "-mx-2 flex gap-3 rounded-lg p-2 transition-colors duration-700 data-highlighted:bg-primary/10 motion-reduce:transition-none",
      )}
    >
      <Avatar aria-hidden="true">
        <AvatarFallback className="text-xs font-semibold">{initialsOf(author)}</AvatarFallback>
      </Avatar>
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex min-w-0 items-center gap-x-2 text-sm">
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
            <PersonTime
              name={author}
              at={comment.created_at}
              className="text-muted-foreground [&>bdi]:font-medium [&>bdi]:text-foreground [&>time]:text-xs"
            />
            {comment.edited_at && !comment.deleted ? <EditedMarker comment={comment} /> : null}
          </span>
          {!locked && !comment.deleted && (comment.can_edit || comment.can_delete) && !editor ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t`Actions for comment: ${author}`}
                    className="shrink-0 pointer-coarse:size-11"
                  />
                }
              >
                <MoreHorizontalIcon aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {comment.can_edit ? (
                  <DropdownMenuItem onClick={onEdit}>
                    <PencilIcon aria-hidden="true" />
                    {t`Edit comment`}
                  </DropdownMenuItem>
                ) : null}
                {comment.can_delete ? (
                  <DropdownMenuItem variant="destructive" onClick={onDelete}>
                    <Trash2Icon aria-hidden="true" />
                    {t`Delete comment`}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        {editor ??
          (comment.deleted ? (
            <p className="text-sm text-muted-foreground italic">{t`Comment deleted`}</p>
          ) : (
            <LazySafeMarkdown
              fallbackLines={1}
              headingOffset={3}
              className="text-sm/6 md:text-sm/6"
            >
              {commentMarkdown(comment.body, comment.mentions, t`Unknown person`)}
            </LazySafeMarkdown>
          ))}
      </div>
    </article>
  );
}

function EditedMarker({ comment }: { comment: TaskComment }) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger className="rounded-sm text-xs text-muted-foreground underline decoration-dotted underline-offset-4">
        {t`Edited`}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
        <Revisions comment={comment} />
      </PopoverContent>
    </Popover>
  );
}

function Revisions({ comment }: { comment: TaskComment }) {
  const { t } = useLingui();
  const query = useListTaskCommentRevisions(comment.task_id, comment.id);
  if (query.error) return <p className="text-sm text-destructive">{t`Edits couldn’t be loaded`}</p>;
  if (!query.data) return <LoadingStatus />;
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">{t`Earlier versions`}</p>
      <ol className="grid max-h-72 gap-3 overflow-y-auto">
        {query.data.items.map((revision) => (
          <li key={revision.id} className="grid gap-1 border-s-2 ps-3">
            <PersonTime at={revision.replaced_at} className="text-xs text-muted-foreground" />
            <LazySafeMarkdown
              fallbackLines={1}
              headingOffset={3}
              className="text-sm/6 text-muted-foreground md:text-sm/6"
            >
              {commentMarkdown(revision.body, comment.mentions, t`Unknown person`)}
            </LazySafeMarkdown>
          </li>
        ))}
      </ol>
    </div>
  );
}
