import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { createIdempotencyKey } from "@/api/client";
import { moveTask } from "@/api/generated/endpoints/tasks/tasks";
import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { toast } from "@/components/ui/toast-manager";
import {
  canReorder,
  laneOf,
  mayBeReviewerMove,
  moveBody,
  placeInLane,
  planLaneMove,
  reviewerDecision,
  type BoardLane,
  type BoardScope,
  type NotedDecision,
  type Placement,
  type RefuseReason,
} from "@/features/tasks/board/board-model";
import {
  asTask,
  cachedIds,
  withoutTask,
  withTaskAt,
  withTaskReplaced,
  type BoardPages,
} from "@/features/tasks/board/board-pages";
import { laneKey } from "@/features/tasks/board/lane-query";
import { openReviewNote } from "@/features/tasks/board/review-note-store";
import type { TaskFilters } from "@/features/tasks/filters/filter-model";
import { fetchLatestTask, storeTask } from "@/features/tasks/queries";
import { originalPlacement, submittedReviewId } from "@/features/tasks/undo/task-undo-model";
import { useReviewApproval } from "@/features/tasks/undo/use-review-approval";
import { useTaskUndo } from "@/features/tasks/undo/use-task-undo";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { taskStatusLabels } from "@/shared/display/task-status";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

const refuseMessages: Record<RefuseReason, MessageDescriptor> = {
  no_permission: msg`Can’t be moved`,
};

export type PendingDecision = { task: TaskDetail; reviewId: string; decision: NotedDecision };

type Move = { task: Task; from: BoardLane; to: BoardLane; placement: Placement };
type Shown = { origin: Placement; putBack: () => void };

export function useCardMoves({
  scope,
  filters,
  lanes,
  onPlaced,
}: {
  scope: BoardScope;
  filters: TaskFilters;
  lanes: readonly BoardLane[];
  onPlaced: (taskId: string) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const { offerMove } = useTaskUndo();
  const { approve } = useReviewApproval();
  const [busy, setBusy] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<PendingDecision | null>(null);

  const refuse = (reason: RefuseReason) =>
    toast.add({ type: "error", title: i18n._(refuseMessages[reason]) });

  const show = ({ task, from, to, placement }: Move): Shown => {
    const fromKey = laneKey(scope, from, filters);
    const toKey = laneKey(scope, to, filters);
    const fromBefore = queryClient.getQueryData<BoardPages>(fromKey);
    const toBefore = queryClient.getQueryData<BoardPages>(toKey);
    const origin = originalPlacement(cachedIds(queryClient, fromKey), task.id);
    const placed: Task = {
      ...task,
      status: to.status,
      board_column_id: to.columnId ?? (from.status === to.status ? task.board_column_id : null),
    };
    setMoved(task.id);
    onPlaced(task.id);
    if (from.key !== to.key) {
      queryClient.setQueryData<BoardPages>(fromKey, (d) => withoutTask(d, task.id));
    }
    queryClient.setQueryData<BoardPages>(toKey, (d) => withTaskAt(d, placed, placement));
    return {
      origin,
      putBack: () => {
        queryClient.setQueryData(fromKey, fromBefore);
        queryClient.setQueryData(toKey, toBefore);
      },
    };
  };

  const showSaved = (updated: TaskDetail, to: BoardLane) => {
    storeTask(queryClient, updated);
    queryClient.setQueryData<BoardPages>(
      laneKey(scope, laneOf(updated, lanes) ?? to, filters),
      (d) => withTaskReplaced(d, asTask(updated)),
    );
  };

  const save = async (move: Move, submit: boolean, origin: Placement) => {
    const { task, from, to, placement } = move;
    const updated = await moveTask(task.id, moveBody(from, to, placement), {
      "Idempotency-Key": createIdempotencyKey(),
    });
    showSaved(updated, to);
    const statusName = to.name ?? i18n._(taskStatusLabels[to.status]);
    const reviewId = submittedReviewId(submit, updated);
    const title = reviewId ? t`Submitted for review` : t`Moved to ${statusName}`;
    const addNote = reviewId
      ? {
          children: t`Add note`,
          onClick: () => openReviewNote({ taskId: task.id, title: task.title, reviewId }),
        }
      : undefined;
    if (!offerMove(title, task, updated, origin, addNote) && from.key !== to.key) {
      toast.add({ type: "success", title });
    }
  };

  const whileBusy = async (move: Move, run: () => Promise<void>, putBack: () => void) => {
    setBusy(move.task.id);
    try {
      await run();
    } catch (e) {
      putBack();
      showErrorToast(i18n, e);
    }
    setBusy(null);
    if (move.from.key !== move.to.key) void invalidateAfterTaskChange(queryClient, move.task);
  };

  const plainMove = (move: Move) => {
    const plan = planLaneMove(move.task, move.from, move.to);
    if (plan.kind === "none") return;
    if (plan.kind !== "move") return refuse("no_permission");
    const { origin, putBack } = show(move);
    return whileBusy(move, () => save(move, plan.submit, origin), putBack);
  };

  const reviewerMove = (move: Move) => {
    const { task, from, to, placement } = move;
    const approving = to.status === "done";
    const plan = planLaneMove(task, from, to);
    let shown: Shown | null = approving ? show(move) : null;
    const run = async () => {
      const detail = await fetchLatestTask(queryClient, task.id);
      const review = detail.reviews.find((r) => r.status === "pending");
      const decision = reviewerDecision(detail.status, to.status, review?.permissions);
      if (review && decision) {
        if (decision === "approve") {
          const place = canReorder(detail) ? placeInLane(to, placement) : null;
          showSaved(await approve(detail, review.id, place), to);
          return;
        }
        setDeciding({ task: detail, reviewId: review.id, decision });
        return;
      }
      if (plan.kind !== "move") {
        shown?.putBack();
        refuse("no_permission");
        return;
      }
      shown ??= show(move);
      await save(move, plan.submit, shown.origin);
    };
    return whileBusy(move, run, () => shown?.putBack());
  };

  const move = (next: Move) => {
    const { task, from, to } = next;
    if (from.key === to.key) {
      if (!canReorder(task)) return void refuse("no_permission");
      const { origin, putBack } = show(next);
      return void whileBusy(next, () => save(next, false, origin), putBack);
    }
    if (mayBeReviewerMove(task.status, to.status)) return void reviewerMove(next);
    return void plainMove(next);
  };

  return { move, busy, moved, deciding, closeDecision: () => setDeciding(null) };
}
