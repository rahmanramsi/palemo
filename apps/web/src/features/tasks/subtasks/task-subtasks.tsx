import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";

import { createTask, getListTasksQueryKey, listTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { Task } from "@/api/generated/model/task";
import type { TaskCreate } from "@/api/generated/model/taskCreate";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BoardDue } from "@/features/tasks/board/board-due";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { isClosedStatus } from "@/features/tasks/labels";
import { openedFromParent } from "@/features/tasks/opened-from";
import { storeTask } from "@/features/tasks/queries";
import { TITLE_MAX } from "@/features/tasks/schemas";
import {
  canCreateSubtask,
  isSubtaskFinished,
  mergeSubtasks,
  showsSubtasks,
  subtaskCreateBody,
  visibleSubtasks,
} from "@/features/tasks/subtasks/subtask-model";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskNumber } from "@/shared/display/task-number";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { nextCursorParam } from "@/shared/data-table/load-more";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import { cn } from "@/shared/lib/utils";

const SUBTASKS_SUFFIX = "subtasks";

function useMoreSubtasks(task: TaskDetail, enabled: boolean) {
  const params: ListTasksParams = { division_id: task.division_id, parent_id: task.id };
  const start = task.subtasks_next_cursor;
  return useInfiniteQuery({
    queryKey: [...getListTasksQueryKey(params), SUBTASKS_SUFFIX, start],
    queryFn: ({ pageParam, signal }) => listTasks({ ...params, cursor: pageParam }, { signal }),
    initialPageParam: start ?? "",
    getNextPageParam: nextCursorParam,
    enabled: enabled && start !== null,
  });
}

function SubtaskRow({ task, parent }: { task: Task; parent: TaskDetail }) {
  const title = task.title;
  return (
    <li className="relative grid min-w-0 gap-1 px-3 py-2 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring sm:flex sm:min-h-11 sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <TaskNumber value={task.key} className="shrink-0" />
        <Link
          to="/tasks/$taskId"
          params={{ taskId: task.id }}
          dir="auto"
          title={title}
          state={openedFromParent(parent)}
          className={cn(
            "min-w-0 truncate text-sm font-medium outline-none underline-offset-4 after:absolute after:inset-0 hover:underline",
            isSubtaskFinished(task) &&
              "text-muted-foreground line-through decoration-muted-foreground/60",
          )}
        >
          {title}
        </Link>
      </div>
      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
        <TaskStatusBadge status={task.status} />
        <BoardDue dueDate={task.due_date} closed={isClosedStatus(task.status)} />
        <PicAvatars people={task.assignees} className="relative z-10 ms-auto sm:ms-0" />
      </div>
    </li>
  );
}

function SubtaskComposer({ parent, onClose }: { parent: TaskDetail; onClose: () => void }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const deleted = useTaskDeleted();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const create = useIdempotentAction((body: TaskCreate, key) =>
    createTask(body, { "Idempotency-Key": key }),
  );
  const submit = async () => {
    const value = title.trim();
    if (!value || saving || deleted) return;
    setSaving(true);
    try {
      const detail = await create(subtaskCreateBody(parent, value));
      storeTask(queryClient, detail);
      setTitle("");
      void invalidateAfterTaskChange(queryClient, detail);
    } catch (e) {
      showErrorToast(i18n, e);
    } finally {
      setSaving(false);
      fieldRef.current?.focus();
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Input
        ref={(el) => {
          if (el && !fieldRef.current) el.focus();
          fieldRef.current = el;
        }}
        aria-label={t`Sub-task title`}
        dir="auto"
        readOnly={deleted}
        value={title}
        maxLength={TITLE_MAX}
        autoComplete="off"
        enterKeyHint="done"
        className="min-w-0 flex-1 basis-48"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <div className={cn("flex items-center gap-2", deleted && "hidden")}>
        <Button
          type="button"
          className="pointer-coarse:h-11"
          disabled={saving || title.trim() === ""}
          onClick={() => void submit()}
        >
          {saving ? (
            <Loader2Icon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          ) : null}
          {t`Add sub-task`}
        </Button>
        <Button type="button" variant="outline" className="pointer-coarse:h-11" onClick={onClose}>
          {t`Cancel`}
        </Button>
      </div>
    </div>
  );
}

export function TaskSubtasks({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const [adding, setAdding] = useState(false);
  const [loadMore, setLoadMore] = useState(false);
  const focusAddOnMount = useRef(false);
  const more = useMoreSubtasks(task, loadMore);
  const composing = useTaskDeleted() && adding;
  if (!showsSubtasks(task) && !composing) return null;
  const extra = more.data ? more.data.pages.flatMap((p) => p.items) : [];
  const rows = visibleSubtasks(task, mergeSubtasks(task.subtasks, extra));
  const hasMore = loadMore
    ? more.isPending || more.isError || more.hasNextPage
    : task.subtasks_next_cursor !== null;
  const showMore = () => {
    if (!loadMore) setLoadMore(true);
    else if (!more.data) void more.refetch();
    else void more.fetchNextPage();
  };
  const fetching = loadMore && (more.isFetching || more.isFetchingNextPage);
  const { done, total } = task.subtask_progress;
  return (
    <section
      aria-label={t`Sub-tasks`}
      className="grid min-w-0 grid-cols-1 content-start gap-3"
      data-slot="task-subtasks"
    >
      {total > 0 || rows.length > 0 || hasMore ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold">{t`Sub-tasks`}</h2>
          {total > 0 ? (
            <p className="font-numeric text-sm text-muted-foreground tabular-nums">
              {t`${done} of ${total} done`}
            </p>
          ) : null}
        </div>
      ) : null}
      {rows.length > 0 ? (
        <ul className="grid divide-y rounded-lg border" aria-label={t`Sub-tasks`}>
          {rows.map((row) => (
            <SubtaskRow key={row.id} task={row} parent={task} />
          ))}
        </ul>
      ) : null}
      {hasMore ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit pointer-coarse:h-11"
          disabled={fetching}
          onClick={showMore}
        >
          {fetching ? (
            <Loader2Icon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
          ) : null}
          {t`Load more`}
        </Button>
      ) : null}
      {canCreateSubtask(task) || composing ? (
        adding ? (
          <SubtaskComposer
            parent={task}
            onClose={() => {
              focusAddOnMount.current = true;
              setAdding(false);
            }}
          />
        ) : (
          <Button
            ref={(el) => {
              if (el && focusAddOnMount.current) {
                focusAddOnMount.current = false;
                el.focus();
              }
            }}
            type="button"
            variant="ghost"
            size="sm"
            className="-ms-2.5 w-fit text-muted-foreground pointer-coarse:h-11"
            onClick={() => setAdding(true)}
          >
            <PlusIcon aria-hidden="true" data-icon="inline-start" />
            {t`Add sub-task`}
          </Button>
        )
      ) : null}
    </section>
  );
}
