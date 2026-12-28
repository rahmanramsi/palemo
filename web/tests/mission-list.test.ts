import { describe, expect, test } from "bun:test";

import type { MissionSummaryItem } from "../src/api/generated/model/missionSummaryItem";
import type { Objective } from "../src/api/generated/model/objective";
import { addedToListFrom, divisionListYearFrom } from "../src/features/objectives/list-return";
import {
  missionGroups,
  withAddedObjective,
  yearCounts,
} from "../src/features/objectives/mission-list";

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
    const groups = missionGroups(summary, [objective("o1", "m1")], { late: false });
    expect(groups.map((g) => [g.mission.id, g.objectives.length])).toEqual([
      ["m1", 1],
      ["m2", 0],
    ]);
  });

  test("an objective of a mission missing from the summary is not lost", () => {
    const groups = missionGroups(summary, [objective("o9", "m9")], { late: false });
    expect(groups.at(-1)?.mission.id).toBe("m9");
  });

  test("filters hide other missions and, for late, empty ones", () => {
    const rows = [objective("o1", "m1")];
    expect(missionGroups(summary, rows, { missionId: "m2", late: false })).toHaveLength(1);
    expect(missionGroups(summary, rows, { late: true }).map((g) => g.mission.id)).toEqual(["m1"]);
  });
});

test("an added objective is not listed twice", () => {
  const rows = [objective("o1", "m1")];
  expect(withAddedObjective(rows, objective("o1", "m1"))).toBe(rows);
  expect(withAddedObjective(rows, undefined)).toBe(rows);
  expect(withAddedObjective(rows, objective("o2", "m1"))).toHaveLength(2);
});

test("the year counts add up the missions", () => {
  expect(yearCounts([item("m1", 2, 5), item("m2", 1, 0)])).toEqual({ objectives: 3, kpis: 5 });
  expect(yearCounts([])).toEqual({ objectives: 0, kpis: 0 });
});

describe("history state for the way back", () => {
  const id = "01a26b0d-7d40-7d36-8fff-395d73d8e5ef";

  test("accepts record ids only", () => {
    expect(addedToListFrom({ divisionListAdded: { objectiveId: id, kpiId: id } })).toEqual({
      objectiveId: id,
      kpiId: id,
    });
    expect(addedToListFrom({ divisionListAdded: { objectiveId: id, kpiId: null } })).toEqual({
      objectiveId: id,
      kpiId: null,
    });
    expect(addedToListFrom({ divisionListAdded: { objectiveId: '"]', kpiId: null } })).toBeNull();
    expect(addedToListFrom({ divisionListAdded: { objectiveId: id, kpiId: "x" } })).toBeNull();
    expect(addedToListFrom({})).toBeNull();
  });

  test("the year is a whole number", () => {
    expect(divisionListYearFrom({ divisionListYear: 2026 })).toBe(2026);
    expect(divisionListYearFrom({ divisionListYear: 1.5 })).toBeNull();
    expect(divisionListYearFrom({})).toBeNull();
  });
});
