import { isTaskId } from "@/features/tasks/queries";
import { useOverlayParam } from "@/shared/overlays/use-overlay-param";

export const TASK_SHEET_PARAM = "task";

export type TaskSheetControls = {
  taskId: string | undefined;
  open: (taskId: string) => void;
  close: () => void;
};

export function useTaskSheet(): TaskSheetControls {
  const overlay = useOverlayParam(TASK_SHEET_PARAM);
  const taskId = overlay.value && isTaskId(overlay.value) ? overlay.value : undefined;
  return {
    taskId,
    open: (id) => {
      if (id !== taskId) overlay.open(id);
    },
    close: () => overlay.close(),
  };
}
