import { describe, expect, test } from "bun:test";

import { addedKpiFrom, goalMapYearFrom } from "../src/features/objectives/goal-map/kpi-return";

const objectiveId = "0193f0d2-7a3c-7000-8000-00000000d101";
const kpiId = "0193f0d2-7a3c-7000-8000-00000000d102";
const from = (goalMapAddedKpi: unknown) =>
  addedKpiFrom({ goalMapAddedKpi } as Parameters<typeof addedKpiFrom>[0]);

describe("addedKpiFrom", () => {
  test("reads the KPI that was just created", () => {
    expect(from({ objectiveId, kpiId })).toEqual({ objectiveId, kpiId });
  });

  test("ignores a missing or malformed value", () => {
    for (const value of [undefined, null, "x", {}, { objectiveId }, { objectiveId, kpiId: "x" }]) {
      expect(from(value)).toBeNull();
    }
  });
});

describe("goalMapYearFrom", () => {
  test("is set only when the form was opened from the map", () => {
    expect(goalMapYearFrom({ goalMapYear: 2026 } as Parameters<typeof goalMapYearFrom>[0])).toBe(
      2026,
    );
    expect(goalMapYearFrom({} as Parameters<typeof goalMapYearFrom>[0])).toBeNull();
  });
});
