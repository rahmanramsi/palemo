import { createContext, useContext } from "react";

import type { Review } from "@/api/generated/model/review";
import type { ReviewDecision } from "@/api/generated/model/reviewDecision";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import {
  decidableReview,
  type DecisionDraft,
  type LostDecision,
} from "@/features/reviews/decision-model";

type BridgeState = {
  busy: boolean;
  choose: (decision: ReviewDecision) => void;
  approveNow: () => void;
} | null;

export interface DecisionBridge {
  set: (state: BridgeState) => void;
  get: () => BridgeState;
  subscribe: (listener: () => void) => () => void;
}

export function createDecisionBridge(): DecisionBridge {
  let state: BridgeState = null;
  const listeners = new Set<() => void>();
  return {
    set: (next) => {
      state = next;
      listeners.forEach((l) => l());
    },
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export interface TaskDecision {
  taskId: string;
  review: Review | null;
  lost: LostDecision | null;
  bridge: DecisionBridge;
  hold: (review: Review | null) => void;
  loseRace: (review: Review) => void;
  draftOf: (reviewId: string) => DecisionDraft | undefined;
  reportDraft: (draft: DecisionDraft) => void;
}

export const TaskDecisionContext = createContext<TaskDecision | null>(null);

export function useTaskDecision(task: TaskDetail): TaskDecision | null {
  const decision = useContext(TaskDecisionContext);
  return decision?.taskId === task.id ? decision : null;
}

export function useDecidingReview(task: TaskDetail): Review | null {
  const decision = useTaskDecision(task);
  return decision ? decision.review : decidableReview(task);
}
