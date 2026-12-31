import type { PanelRef } from "@/features/dashboard/panel/panel-ref";
import { DivisionRecord } from "@/features/dashboard/panel/division-record";
import { KpiRecord } from "@/features/dashboard/panel/kpi-record";
import { PersonContent } from "@/features/people/components/person-sheet";

export default function PanelRecord({
  record,
  year,
  onGone,
}: {
  record: PanelRef;
  year: number | undefined;
  onGone: () => void;
}) {
  if (record.kind === "kpi") return <KpiRecord kpiId={record.id} onGone={onGone} />;
  if (record.kind === "division") return <DivisionRecord divisionId={record.id} year={year} />;
  return <PersonContent target={record} />;
}
