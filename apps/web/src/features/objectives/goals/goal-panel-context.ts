import { createContext, use } from "react";

import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import type { GoalRef } from "@/features/objectives/goals/goal-ref";

export interface GoalPanelControl {
  root: string | null;
  current: string | null;
  open: (ref: GoalRef) => void;
  follow: (ref: GoalRef) => void;
}

export const GoalPanelContext = createContext<GoalPanelControl | null>(null);

export function useGoalPanel(): GoalPanelControl | null {
  return use(GoalPanelContext);
}

export type GoalSource = { divisions: readonly GoalTreeDivision[]; isPending: boolean };

export const GoalSourceContext = createContext<GoalSource | null>(null);

export function useGoalSource(): GoalSource | null {
  return use(GoalSourceContext);
}
