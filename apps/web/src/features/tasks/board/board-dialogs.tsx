import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense } from "react";

import { createIdempotencyKey } from "@/api/client";
import { getListTasksQueryKey, unarchiveTask } from "@/api/generated/endpoints/tasks/tasks";
import type { BoardColumnList } from "@/api/generated/model/boardColumnList";
import { toast } from "@/components/ui/toast-manager";
import type { BoardBar, BoardScope } from "@/features/tasks/board/board-model";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { storeTask } from "@/features/tasks/queries";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { lazyWithRetry } from "@/shared/lib/lazy";

const BoardColumnsDialog = lazyWithRetry(
  () => import("@/features/tasks/board/board-columns-dialog"),
);
const BoardArchiveSheet = lazyWithRetry(() => import("@/features/tasks/board/board-archive-sheet"));
const ManageLabelsDialog = lazyWithRetry(
  () => import("@/features/tasks/labels/manage-labels-dialog"),
);

export function BoardDialogs({
  bar,
  scope,
  filters,
  divisionId,
  columns,
}: {
  bar: BoardBar;
  scope: BoardScope;
  filters: TaskFilters;
  divisionId: string | undefined;
  columns?: BoardColumnList | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const { dialog, onClose } = bar;

  const restore = async (taskId: string) => {
    try {
      const updated = await unarchiveTask(taskId, { "Idempotency-Key": createIdempotencyKey() });
      storeTask(queryClient, updated);
      toast.add({ type: "success", title: t`Restored` });
    } catch (e) {
      showErrorToast(i18n, e);
    } finally {
      void queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
    }
  };

  return (
    <Suspense fallback={null}>
      {dialog === "columns" && scope.project_id && columns ? (
        <BoardColumnsDialog projectId={scope.project_id} columns={columns} onClose={onClose} />
      ) : null}
      {dialog === "labels" && divisionId ? (
        <ManageLabelsDialog
          divisionId={divisionId}
          open
          onOpenChange={(open: boolean) => {
            if (!open) onClose();
          }}
        />
      ) : null}
      {dialog === "archive" ? (
        <BoardArchiveSheet scope={scope} filters={filters} onRestore={restore} onClose={onClose} />
      ) : null}
    </Suspense>
  );
}
