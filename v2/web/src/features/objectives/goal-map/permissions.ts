import type { Objective } from "@/api/generated/model/objective";
import { KPI_LIMIT } from "@/features/objectives/queries";

export function canAddKpiFromMap(objective: Pick<Objective, "permissions" | "kpis">): boolean {
  return objective.permissions?.can_edit === true && objective.kpis.length < KPI_LIMIT;
}
