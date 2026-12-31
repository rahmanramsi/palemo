import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import { moveMyAssignedTask, undoMyAssignedTaskMove } from "@/api/generated/endpoints/me/me";
import type { MyTaskPlace } from "@/api/generated/model/myTaskPlace";
import type { Task } from "@/api/generated/model/task";
import { holdRealtimeUpdates } from "@/app/realtime/stream";
import { toast } from "@/components/ui/toast-manager";
import {
  groupOfTask,
  isSameSpot,
  spotOf,
  withSavedPlace,
  withTaskPlaced,
  type MineSpot,
  type MineTasks,
} from "@/features/tasks/mine/mine-model";
import type { useMineGroupLabels } from "@/features/tasks/mine/labels";
import { TASK_UNDO_MS } from "@/features/tasks/undo/task-undo-model";
import { closeUndoToasts, rememberUndoToast } from "@/features/tasks/undo/undo-toasts";
import { useActionErrorToast } from "@/shared/async/action-error-toast";

type Change = {
  task: Task;
  from: MineSpot;
  save: () => Promise<MyTaskPlace>;
  onSaved?: (place: MyTaskPlace) => void;
};

const toastKey = (taskId: string) => `my-place:${taskId}`;

export function useMineMoves(
  divisionId: string,
  key: readonly unknown[],
  labels: ReturnType<typeof useMineGroupLabels>,
) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const showError = useActionErrorToast();
  const waiting = useRef<Change[]>([]);
  const running = useRef(false);
  const stale = useRef(false);
  const versions = useRef(new Map<string, number>());
  const [saving, setSaving] = useState(false);
  useEffect(() => (saving ? holdRealtimeUpdates() : undefined), [saving]);

  const read = () => queryClient.getQueryData<MineTasks>(key);
  const write = (update: (data: MineTasks | undefined) => MineTasks | undefined) =>
    queryClient.setQueryData<MineTasks>(key, update);
  const reload = () => queryClient.invalidateQueries({ queryKey: key, exact: true });

  const versionOf = (task: Task): number => {
    const data = read();
    const shown = data && groupOfTask(data, task.id)?.items.find((item) => item.id === task.id);
    const cached = (shown ?? task).my_place?.version ?? 1;
    return Math.max(cached, versions.current.get(task.id) ?? 1);
  };

  const run = async () => {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    for (let change = waiting.current[0]; change; change = waiting.current[0]) {
      const { task, save, onSaved } = change;
      try {
        const place = await save();
        versions.current.set(task.id, place.version);
        write((data) => withSavedPlace(data, task.id, place));
        waiting.current.shift();
        onSaved?.(place);
      } catch (error) {
        const undone = waiting.current.splice(0).reverse();
        write((data) =>
          undone.reduce((shown, { task: back, from }) => withTaskPlaced(shown, back, from), data),
        );
        versions.current.delete(task.id);
        stale.current = true;
        showError(error, reload);
      }
    }
    running.current = false;
    setSaving(false);
    if (!stale.current) return;
    stale.current = false;
    void reload();
  };

  const apply = (change: Change, to: MineSpot) => {
    if (queryClient.isFetching({ queryKey: key, exact: true }) > 0) {
      stale.current = true;
      void queryClient.cancelQueries({ queryKey: key, exact: true });
    }
    write((data) => withTaskPlaced(data, change.task, to));
    waiting.current.push(change);
    void run();
  };

  const undo = (task: Task, back: MineSpot, version: number) => {
    const data = read();
    const from = data && spotOf(data, task.id);
    stale.current = true;
    apply(
      {
        task,
        from: from ?? back,
        save: () =>
          undoMyAssignedTaskMove(
            task.id,
            { division_id: divisionId },
            { "If-Match": ifMatch(version), "Idempotency-Key": createIdempotencyKey() },
          ),
      },
      back,
    );
  };

  const move = (task: Task, to: MineSpot): boolean => {
    const data = read();
    const from = data && spotOf(data, task.id);
    if (!from || isSameSpot(data, task.id, to)) return false;
    const groupName = labels[to.group];
    closeUndoToasts(toastKey(task.id));
    apply(
      {
        task,
        from,
        save: () =>
          moveMyAssignedTask(
            task.id,
            { group: to.group, ...to.placement },
            { division_id: divisionId },
            {
              "If-Match": ifMatch(versionOf(task)),
              "Idempotency-Key": createIdempotencyKey(),
            },
          ),
        onSaved: (place) => {
          if (waiting.current.some((next) => next.task.id === task.id)) return;
          const toastId = toast.add({
            type: "success",
            title: t`Moved to ${groupName}`,
            timeout: TASK_UNDO_MS,
            actionProps: {
              children: t`Undo`,
              onClick: () => undo(task, from, place.version),
            },
          });
          rememberUndoToast(toastKey(task.id), toastId);
        },
      },
      to,
    );
    return true;
  };

  return { move };
}
