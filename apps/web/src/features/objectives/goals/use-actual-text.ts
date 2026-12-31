import { useLingui } from "@lingui/react/macro";

import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import { countsUpToTarget } from "@/features/objectives/counts-up";
import { percentValueText } from "@/features/objectives/percent-value";
import { useFormat } from "@/shared/lib/format";

type Figures = Pick<
  KpiSummary,
  | "actual"
  | "target_value"
  | "unit"
  | "direction"
  | "baseline_value"
  | "actual_source"
  | "aggregation"
>;

export function useActualText() {
  const { t } = useLingui();
  const format = useFormat();
  return (kpi: Figures) => {
    const { actual, target_value: target } = kpi;
    const unit = kpi.unit.trim();
    const value = (n: number) => (unit === "%" ? percentValueText(format, n) : format.number(n));
    const withUnit = (text: string) => (unit && unit !== "%" ? `${text} ${unit}` : text);
    if (actual === null) return t`No actual`;
    const partText = value(actual);
    if (target === null) return withUnit(partText);
    const wholeText = withUnit(value(target));
    return countsUpToTarget(kpi)
      ? t`${partText} of ${wholeText}`
      : t`${partText}, target ${wholeText}`;
  };
}
