import type { KpiSummary } from "@/api/generated/model/kpiSummary";

type CountedKpi = Pick<
  KpiSummary,
  "actual" | "direction" | "baseline_value" | "actual_source" | "aggregation"
>;

export function countsUpToTarget(kpi: CountedKpi): boolean {
  if (kpi.actual === null || kpi.actual < 0) return false;
  if (kpi.direction !== "higher_is_better" || (kpi.baseline_value ?? 0) !== 0) return false;
  return (
    kpi.actual_source === "tasks_done" ||
    (kpi.actual_source === "checkins" && kpi.aggregation === "sum")
  );
}
