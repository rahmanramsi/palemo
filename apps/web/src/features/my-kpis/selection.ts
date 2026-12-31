import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { entryKey, type SheetRow } from "@/features/my-kpis/entry-state";

export type SheetItem = { kind: "due"; row: SheetRow } | { kind: "other"; item: KpiWithObjective };

export function itemKey(item: SheetItem): string {
  return item.kind === "due" ? item.row.target.key : item.item.kpi.id;
}

export function itemKpi(item: SheetItem): KpiWithObjective {
  return item.kind === "due" ? item.row.target : item.item;
}

export function itemSearch(item: SheetItem): { kpi: string; at?: string } {
  const { kpi } = itemKpi(item);
  return item.kind === "due" ? { kpi: kpi.id, at: item.row.target.period.start } : { kpi: kpi.id };
}

export function rowKeyToFill(
  rows: readonly SheetRow[],
  kpiId: string,
  periodStart: string | undefined,
  selectedKey: string | null,
): string | undefined {
  const due = rows.filter(({ target }) => target.kpi.id === kpiId);
  const wanted = periodStart ? entryKey(kpiId, periodStart) : selectedKey;
  const row = due.find(({ target }) => target.key === wanted);
  return (row ?? (periodStart ? undefined : due[0]))?.target.key;
}

export function selectedItemKey(
  rows: readonly SheetRow[],
  kpiId: string | undefined,
  periodStart: string | undefined,
): string | null {
  if (!kpiId) return null;
  const due = rows.filter(({ target }) => target.kpi.id === kpiId);
  const wanted = periodStart ? entryKey(kpiId, periodStart) : undefined;
  const row = due.find(({ target }) => target.key === wanted) ?? due[0];
  return row?.target.key ?? kpiId;
}
