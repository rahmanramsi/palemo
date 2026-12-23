import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";

import { getListMySnoozesQueryKey } from "@/api/generated/endpoints/me/me";
import type { SnoozeInput } from "@/api/generated/model/snoozeInput";
import type { SnoozeResult } from "@/api/generated/model/snoozeResult";
import { toast } from "@/components/ui/toast-manager";
import {
  endSnoozeVariables,
  snoozeVariables,
  useCancelSnooze,
  useReturnSnooze,
  useSnoozeTask,
  useUndoNewSnooze,
} from "@/features/collaboration/snooze/queries";
import {
  SNOOZE_UNDO_MS,
  snoozeThenOffer,
  snoozeUndoOf,
} from "@/features/collaboration/snooze/snooze-model";
import { useActionErrorToast } from "@/shared/async/action-error-toast";

export function useSnoozeActions() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const snoozeTask = useSnoozeTask();
  const returnSnooze = useReturnSnooze();
  const cancelSnooze = useCancelSnooze();
  const undoNewSnooze = useUndoNewSnooze();
  const showError = useActionErrorToast();
  const onError = (error: unknown) =>
    showError(error, () => queryClient.invalidateQueries({ queryKey: getListMySnoozesQueryKey() }));

  const undo = (taskId: string, result: SnoozeResult) => {
    const plan = snoozeUndoOf(result);
    const request =
      plan.kind === "delete"
        ? undoNewSnooze.mutateAsync(endSnoozeVariables(taskId))
        : snoozeTask.mutateAsync(snoozeVariables(taskId, plan.input));
    void request.catch(onError);
  };

  const confirm = (taskId: string, result: SnoozeResult) => {
    toast.add({
      type: "success",
      title: t`Snoozed`,
      timeout: SNOOZE_UNDO_MS,
      actionProps: { children: t`Undo`, onClick: () => undo(taskId, result) },
    });
  };

  return {
    snooze: (taskId: string, input: SnoozeInput) =>
      void snoozeThenOffer(
        () => snoozeTask.mutateAsync(snoozeVariables(taskId, input)),
        (result) => confirm(taskId, result),
        onError,
      ),
    snoozeAsync: async (taskId: string, input: SnoozeInput) => {
      const result = await snoozeTask.mutateAsync(snoozeVariables(taskId, input));
      confirm(taskId, result);
      return result;
    },
    returnNow: (taskId: string, onSuccess?: () => void) =>
      returnSnooze.mutate(endSnoozeVariables(taskId), {
        onError,
        ...(onSuccess ? { onSuccess } : {}),
      }),
    cancel: (taskId: string, onSuccess?: () => void) =>
      cancelSnooze.mutate(endSnoozeVariables(taskId), {
        onError,
        ...(onSuccess ? { onSuccess } : {}),
      }),
  };
}

export type SnoozeActions = ReturnType<typeof useSnoozeActions>;
