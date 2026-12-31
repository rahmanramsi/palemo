import { entryKey, type SheetRow } from "@/features/my-kpis/entry-state";

export type RowAddress = { kpi: string; at?: string };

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
