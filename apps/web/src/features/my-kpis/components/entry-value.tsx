import type { Kpi } from "@/api/generated/model/kpi";
import { KpiValue } from "@/features/objectives/components/kpi-cells";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { useFormat } from "@/shared/lib/format";

export function ShortValue({ kpi, value }: { kpi: Kpi; value: number }) {
  const format = useFormat();
  if (kpi.unit.trim() === "%") return <KpiValue kpi={kpi} value={value} />;
  return (
    <span className="font-numeric [overflow-wrap:anywhere] tabular-nums">
      {format.number(value)}
    </span>
  );
}

export function LastValue({ kpi }: { kpi: Kpi }) {
  const periodText = usePeriodText();
  if (!kpi.trend) return null;
  return (
    <>
      {periodText(kpi.trend.last_period.label)}{" "}
      <ShortValue kpi={kpi} value={kpi.trend.last_value} />
    </>
  );
}

export function ValueWithUnit({ kpi, value }: { kpi: Kpi; value: number }) {
  const unit = kpi.unit.trim();
  return (
    <>
      <ShortValue kpi={kpi} value={value} />
      {unit === "%" ? null : ` ${unit}`}
    </>
  );
}
