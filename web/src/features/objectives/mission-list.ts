import type { Mission } from "@/api/generated/model/mission";
import type { MissionSummaryItem } from "@/api/generated/model/missionSummaryItem";
import type { Objective } from "@/api/generated/model/objective";

export type MissionGroup = {
  mission: Mission;
  summary: MissionSummaryItem | null;
  objectives: Objective[];
};

export function missionGroups(
  summary: readonly MissionSummaryItem[],
  objectives: readonly Objective[],
  filters: { missionId?: string | undefined; late: boolean },
): MissionGroup[] {
  const byMission = new Map<string, Objective[]>();
  for (const o of objectives) {
    const rows = byMission.get(o.mission.id);
    if (rows) rows.push(o);
    else byMission.set(o.mission.id, [o]);
  }
  const listed = new Set(summary.map((item) => item.mission.id));
  const groups: MissionGroup[] = summary.map((item) => ({
    mission: item.mission,
    summary: item,
    objectives: byMission.get(item.mission.id) ?? [],
  }));
  for (const [missionId, rows] of byMission) {
    const mission = rows[0]?.mission;
    if (mission && !listed.has(missionId))
      groups.push({ mission, summary: null, objectives: rows });
  }
  return groups.filter(
    (g) =>
      (!filters.missionId || g.mission.id === filters.missionId) &&
      (!filters.late || g.objectives.length > 0),
  );
}

export function withAddedObjective(
  objectives: readonly Objective[],
  added: Objective | undefined,
): readonly Objective[] {
  if (!added || objectives.some((o) => o.id === added.id)) return objectives;
  return [...objectives, added];
}

export type YearCounts = { objectives: number; kpis: number };

export function yearCounts(summary: readonly MissionSummaryItem[]): YearCounts {
  return summary.reduce(
    (sum, item) => ({
      objectives: sum.objectives + item.objective_count,
      kpis: sum.kpis + item.kpi_count,
    }),
    { objectives: 0, kpis: 0 },
  );
}
