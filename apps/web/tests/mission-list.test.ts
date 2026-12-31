import { describe, expect, test } from "bun:test";

import type { MissionSummaryItem } from "../src/api/generated/model/missionSummaryItem";
import type { Objective } from "../src/api/generated/model/objective";
import { missionGroups } from "../src/features/objectives/mission-list";

const mission = (id: string, number: number | null = 1) => ({
  id,
  number,
  text: id,
  archived_at: number === null ? "2026-01-01T00:00:00Z" : null,
});
const item = (id: string, objectives: number, kpis: number) =>
  ({
    mission: mission(id),
    objective_count: objectives,
    kpi_count: kpis,
  }) as unknown as MissionSummaryItem;
const objective = (id: string, missionId: string) =>
  ({ id, mission: mission(missionId, null) }) as unknown as Objective;

describe("missionGroups", () => {
  const summary = [item("m1", 1, 2), item("m2", 0, 0)];

  test("keeps the summary order and missions without objectives", () => {
    const groups = missionGroups(summary, [objective("o1", "m1")]);
    expect(groups.map((g) => [g.mission.id, g.objectives.length])).toEqual([
      ["m1", 1],
      ["m2", 0],
    ]);
  });

  test("an objective of a mission missing from the summary is not lost", () => {
    const groups = missionGroups(summary, [objective("o9", "m9")]);
    expect(groups.at(-1)?.mission.id).toBe("m9");
  });
});
