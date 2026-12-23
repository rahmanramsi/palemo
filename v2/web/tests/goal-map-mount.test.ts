import { describe, expect, test } from "bun:test";

import type { KpiSummary } from "../src/api/generated/model/kpiSummary";
import { canAddKpiFromMap } from "../src/features/objectives/goal-map/permissions";
import {
  COLLAPSED_MISSION_GROUPS_MAX,
  missionGroupKey,
  parseCollapsedGroups,
  toggleCollapsedGroup,
} from "../src/features/objectives/mission-groups";
import { KPI_LIMIT } from "../src/features/objectives/queries";

const kpis = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `k${i}` }) as KpiSummary);

describe("canAddKpiFromMap", () => {
  test("follows the objective edit permission", () => {
    expect(canAddKpiFromMap({ permissions: { can_edit: true, can_delete: true }, kpis: [] })).toBe(
      true,
    );
    expect(
      canAddKpiFromMap({ permissions: { can_edit: false, can_delete: false }, kpis: [] }),
    ).toBe(false);
    expect(canAddKpiFromMap({ kpis: [] })).toBe(false);
  });

  test("stops at the KPI limit", () => {
    const permissions = { can_edit: true, can_delete: true };
    expect(canAddKpiFromMap({ permissions, kpis: kpis(KPI_LIMIT - 1) })).toBe(true);
    expect(canAddKpiFromMap({ permissions, kpis: kpis(KPI_LIMIT) })).toBe(false);
  });
});

describe("collapsed mission groups", () => {
  test("keys are per division, year and mission", () => {
    expect(missionGroupKey("d1", 2026, "m1")).toBe("d1:2026:m1");
    expect(missionGroupKey("d1", 2025, "m1")).not.toBe(missionGroupKey("d1", 2026, "m1"));
    expect(missionGroupKey("d2", 2026, "m1")).not.toBe(missionGroupKey("d1", 2026, "m1"));
  });

  test("toggle adds and removes a key", () => {
    const once = toggleCollapsedGroup([], "a");
    expect(once).toEqual(["a"]);
    expect(toggleCollapsedGroup(once, "a")).toEqual([]);
    expect(toggleCollapsedGroup(["a"], "b")).toEqual(["a", "b"]);
  });

  test("storage stays bounded", () => {
    const full = Array.from({ length: COLLAPSED_MISSION_GROUPS_MAX }, (_, i) => `k${i}`);
    const next = toggleCollapsedGroup(full, "new");
    expect(next).toHaveLength(COLLAPSED_MISSION_GROUPS_MAX);
    expect(next.at(-1)).toBe("new");
    expect(next[0]).toBe("k1");
  });

  test("parse ignores invalid stored values", () => {
    expect(parseCollapsedGroups(null)).toEqual([]);
    expect(parseCollapsedGroups("not json")).toEqual([]);
    expect(parseCollapsedGroups('{"a":1}')).toEqual([]);
    expect(parseCollapsedGroups('["a",1,null,"b"]')).toEqual(["a", "b"]);
    expect(parseCollapsedGroups(JSON.stringify(["x".repeat(201), "ok"]))).toEqual(["ok"]);
  });
});
