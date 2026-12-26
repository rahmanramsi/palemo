import { describe, expect, test } from "bun:test";

import type { KpiSummary } from "../src/api/generated/model/kpiSummary";
import { canAddKpi } from "../src/features/objectives/can-add-kpi";
import { KPI_LIMIT } from "../src/features/objectives/queries";

const kpis = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `k${i}` }) as KpiSummary);

describe("canAddKpi", () => {
  test("follows the objective edit permission", () => {
    expect(canAddKpi({ permissions: { can_edit: true, can_delete: true }, kpis: [] })).toBe(true);
    expect(canAddKpi({ permissions: { can_edit: false, can_delete: false }, kpis: [] })).toBe(
      false,
    );
    expect(canAddKpi({ kpis: [] })).toBe(false);
  });

  test("stops at the KPI limit", () => {
    const permissions = { can_edit: true, can_delete: true };
    expect(canAddKpi({ permissions, kpis: kpis(KPI_LIMIT - 1) })).toBe(true);
    expect(canAddKpi({ permissions, kpis: kpis(KPI_LIMIT) })).toBe(false);
  });
});
