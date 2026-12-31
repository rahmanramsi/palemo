import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  type ReactNode,
} from "react";

import {
  getListTaskAttachmentsQueryKey,
  getListTaskAttachmentsUrl,
  useListTaskAttachments,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { toast } from "@/components/ui/toast-manager";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { taskQueryKey } from "@/features/tasks/queries";
import { useRefuseStrayFiles } from "@/shared/editor/use-file-drop";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";
import type { UploadRules } from "@/shared/lib/upload";
import { useReportUnsavedText } from "@/shared/overlays/unsaved-text";
import { useUploadQueue, type UploadQueue } from "@/shared/uploads/use-upload-queue";

export type UploadPlace = "task" | "comment";

type TaskUploads = {
  queues: Record<UploadPlace, UploadQueue>;
  rules: UploadRules | undefined;
  add: (files: File[], place: UploadPlace) => void;
};

const TaskUploadsContext = createContext<TaskUploads | null>(null);

export const useTaskUploads = () => use(TaskUploadsContext);

export function useRefreshAttachments(task: TaskDetail) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListTaskAttachmentsQueryKey(task.id) }),
      queryClient.invalidateQueries({ queryKey: taskQueryKey(task.id) }),
      invalidateAfterTaskChange(queryClient, task),
    ]);
}

export function TaskUploadsProvider({ task, children }: { task: TaskDetail; children: ReactNode }) {
  const { t } = useLingui();
  const deleted = useTaskDeleted();
  const query = useListTaskAttachments(task.id);
  const refresh = useRefreshAttachments(task);
  const inTask = useUploadQueue(refresh);
  const added = useRef(0);
  const inComment = useUploadQueue(async () => {
    added.current += 1;
    await refresh();
  });
  const announceAdded = useEffectEvent(() => {
    const count = added.current;
    if (count === 0) return;
    added.current = 0;
    const title =
      count === 1
        ? t`Attachment added`
        : plural(count, { one: "# attachment added", other: "# attachments added" });
    toast.add({ type: "success", title });
  });
  const commentUploadsDone = inComment.pending === 0;
  useEffect(() => {
    if (commentUploadsDone) announceAdded();
  }, [commentUploadsDone]);
  useReportUnsavedText(inTask.pending + inComment.pending > 0);
  useRefuseStrayFiles();
  const rules = query.data?.limits;
  const uploads = useMemo(() => {
    const add = async (files: File[], place: UploadPlace) => {
      const data = query.data ?? (await query.refetch()).data;
      if (!data || !data.can_upload || deleted) {
        const title = data ? t`Attachments can’t be added` : t`Attachments couldn’t be loaded`;
        toast.add({ type: "error", title });
        return;
      }
      const [queue, other] = place === "task" ? [inTask, inComment] : [inComment, inTask];
      const room = data.limits.max_files - data.items.length - other.pending;
      queue.add(files, data.limits, room);
      void queue.run(getListTaskAttachmentsUrl(task.id));
    };
    return {
      queues: { task: inTask, comment: inComment },
      rules,
      add: (files: File[], place: UploadPlace) => void add(files, place),
    };
  }, [inTask, inComment, rules, query, deleted, task.id, t]);
  return <TaskUploadsContext value={uploads}>{children}</TaskUploadsContext>;
}
