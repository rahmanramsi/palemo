import { createContext, use } from "react";

import type { ActivityRecordType } from "@/features/audit/components/record-activity";

export type ActivityTarget = {
  type: Extract<ActivityRecordType, "objective" | "kpi">;
  id: string;
  version: number;
  name: string;
};

export type RemovableObjective = {
  id: string;
  name: string;
  version: number;
  kpis: readonly unknown[];
};
export type RemovableKpi = { id: string; name: string; objectiveId: string };

export interface GoalActions {
  addObjective: (target: { divisionId: string; missionId?: string | undefined }) => void;
  editObjective: (objectiveId: string) => void;
  managePeople: (objectiveId: string) => void;
  deleteObjective: (objective: RemovableObjective) => void;
  addMission: () => void;
  editMission: (missionId: string) => void;
  deleteKpi: (kpi: RemovableKpi) => void;
  recordActual: (kpiId: string) => void;
  openActivity: (target: ActivityTarget) => void;
  weightsFor: string | null;
  editWeights: (objectiveId: string | null) => void;
}

export const GoalActionsContext = createContext<GoalActions | null>(null);

export function useGoalActions(): GoalActions {
  const actions = use(GoalActionsContext);
  if (!actions) throw new Error("GoalActionsContext missing");
  return actions;
}
