import { useLingui } from "@lingui/react/macro";
import {
  useIsMutating,
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";

import { ifMatch, isVersionMismatchError } from "@/api/client";
import { updateTask } from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskUpdate } from "@/api/generated/model/taskUpdate";
import { settlePendingText } from "@/features/tasks/description/pending-text";
import {
  fieldSaving,
  saveText,
  type FieldSaving,
  type TextBase,
} from "@/features/tasks/edit-model";
import {
  directSaveKey,
  invalidateAfterContextChange,
  type TaskChanges,
} from "@/features/tasks/mutations";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import { useOfferPatchUndo } from "@/features/tasks/inline/use-offer-patch-undo";
import type { TaskValues } from "@/features/tasks/undo/task-undo-model";
import { useTaskUndo } from "@/features/tasks/undo/use-task-undo";
import { useActionErrorToast } from "@/shared/async/action-error-toast";
import { invalidateAfterTaskChange, type TaskParentRef } from "@/shared/lib/task-cache";

export type OpenedTask = Pick<TaskDetail, "id" | "version"> &
  TaskValues &
  Pick<TaskParentRef, "context">;

export function useTaskSaving(taskId: string): boolean {
  return useIsMutating({ mutationKey: directSaveKey(taskId) }) > 0;
}

export function useFieldSaving(
  taskId: string,
  fields: readonly (keyof TaskChanges)[],
): FieldSaving {
  const pending = useMutationState({
    filters: { mutationKey: directSaveKey(taskId), status: "pending" },
    select: ({ state }) => (state.variables as { data?: TaskChanges } | undefined)?.data ?? {},
  });
  return fieldSaving(pending, fields);
}

export function useSendTaskChanges(taskId: string) {
  const queryClient = useQueryClient();
  const { mutateAsync } = useMutation({
    mutationKey: directSaveKey(taskId),
    mutationFn: async ({ version, data }: { version: number; data: TaskChanges }) => {
      const current = await settlePendingText(taskId, version);
      return updateTask(taskId, data as TaskUpdate, { "If-Match": ifMatch(current) });
    },
    onSuccess: (task) => {
      storeTask(queryClient, task);
      void invalidateAfterTaskChange(queryClient, task);
    },
  });
  return (version: number, data: TaskChanges) => mutateAsync({ version, data });
}

export function useDirectSave(taskId: string, onReload?: () => unknown) {
  const queryClient = useQueryClient();
  const send = useSendTaskChanges(taskId);
  const showError = useActionErrorToast();
  const { offerPatch } = useTaskUndo();
  const offerUndo = useOfferPatchUndo();
  const { t } = useLingui();
  return async (opened: OpenedTask, data: TaskChanges): Promise<void> => {
    if (queryClient.isMutating({ mutationKey: directSaveKey(taskId) }) > 0) return;
    try {
      const updated = await send(opened.version, data);
      void invalidateAfterContextChange(queryClient, opened, updated);
      if (!offerPatch(opened, updated, data) && data.review_required !== undefined) {
        offerUndo({
          title: t`Review requirement changed`,
          task: updated,
          changes:
            updated.permissions?.can_change_review_required === true
              ? { review_required: !data.review_required }
              : null,
        });
      }
    } catch (error) {
      showError(error, () => {
        onReload?.();
        return fetchLatestTask(queryClient, taskId);
      });
    }
  };
}

export type TextField = "title" | "description";

export function textBaseOf(task: TaskDetail, field: TextField): TextBase {
  return { version: task.version, text: (task[field] ?? "").trim() };
}

export function useSaveTaskText(taskId: string, field: TextField) {
  const queryClient = useQueryClient();
  const send = useSendTaskChanges(taskId);
  return (base: TextBase, typed: string) =>
    saveText({
      base,
      typed,
      send: (version) =>
        send(
          version,
          field === "title" ? { title: typed } : { description: typed === "" ? null : typed },
        ),
      latest: async () => textBaseOf(await fetchLatestTask(queryClient, taskId), field),
      isConflict: isVersionMismatchError,
    });
}
