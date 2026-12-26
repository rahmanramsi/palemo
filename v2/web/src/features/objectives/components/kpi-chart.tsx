import { useLingui } from "@lingui/react/macro";

import type { Kpi } from "@/api/generated/model/kpi";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { ScheduleChart } from "@/shared/display/schedule-chart";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";

export default function KpiChart({ kpi, describedBy }: { kpi: Kpi; describedBy?: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const today = todayInZone(format.timeZone);
  return (
    <ScheduleChart
      points={(kpi.periods ?? []).map((p) => ({
        key: p.period.start,
        label: periodText(p.period.label),
        actual: p.checkin !== null && p.period.start <= today ? p.actual_to_date : null,
        expected: p.expected,
      }))}
      label={t`Actual to date and expected value per period`}
      actualLabel={t`Actual to date`}
      expectedLabel={t`Expected`}
      describedBy={describedBy}
    />
  );
}
