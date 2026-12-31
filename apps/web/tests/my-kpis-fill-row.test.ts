import { describe, expect, test } from "bun:test";

import type { SheetRow } from "../src/features/my-kpis/entry-state";
import { rowKeyToFill } from "../src/features/my-kpis/selection";

const row = (kpiId: string, start: string) =>
  ({ target: { key: `${kpiId}|${start}`, kpi: { id: kpiId } }, stillDue: true }) as SheetRow;

const rows = [row("a", "2026-10-01"), row("a", "2026-11-01"), row("b", "2026-11-01")];

describe("the row that Record actual fills in", () => {
  test("is the selected period, else the first one waiting", () => {
    expect(rowKeyToFill(rows, "a", undefined, "a|2026-11-01")).toBe("a|2026-11-01");
    expect(rowKeyToFill(rows, "a", undefined, null)).toBe("a|2026-10-01");
    expect(rowKeyToFill(rows, "a", undefined, "b|2026-11-01")).toBe("a|2026-10-01");
  });

  test("is only the asked period when one is asked for", () => {
    expect(rowKeyToFill(rows, "a", "2026-11-01", "a|2026-10-01")).toBe("a|2026-11-01");
    expect(rowKeyToFill(rows, "a", "2026-09-01", "a|2026-10-01")).toBeUndefined();
  });

  test("does not exist for a KPI without a waiting period", () => {
    expect(rowKeyToFill(rows, "c", undefined, "c")).toBeUndefined();
  });
});
