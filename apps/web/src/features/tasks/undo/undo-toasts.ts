import { toast } from "@/components/ui/toast-manager";

const TOASTS_KEPT = 50;

let offered: { taskId: string; toastId: string }[] = [];

export function rememberUndoToast(taskId: string, toastId: string): void {
  offered = [...offered, { taskId, toastId }].slice(-TOASTS_KEPT);
}

export function closeUndoToasts(taskId: string): void {
  const closing = offered.filter((entry) => entry.taskId === taskId);
  offered = offered.filter((entry) => entry.taskId !== taskId);
  for (const { toastId } of closing) toast.close(toastId);
}
