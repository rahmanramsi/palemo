import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import type { DashboardDivision } from "@/api/generated/model/dashboardDivision";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { KpiMenu } from "@/features/dashboard/components/kpi-menu";
import { SectionHeading } from "@/features/dashboard/components/section-heading";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { ScheduleChart } from "@/shared/display/schedule-chart";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const TABLE_ID = "achievement-by-month-table";

export function AchievementByMonth({
  data,
  yearEnded,
}: {
  data: DashboardDivision | undefined;
  yearEnded: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const [asTable, setAsTable] = useState(false);
  const months = (data?.months ?? []).map((m) => ({
    key: String(m.month),
    label: periodText(`${data?.year}-${String(m.month).padStart(2, "0")}`),
    actual: m.achievement,
    expected: m.expected,
  }));
  const measured = months.some((m) => m.actual !== null);
  const title = t`KPI achievement per month`;
  const percent = (value: number | null) => (value === null ? "–" : format.percent(value));
  const toFill = data?.kpis_needing_checkin ?? 0;
  const fromTasks = data?.kpis_counted_from_tasks ?? 0;
  return (
    <section
      aria-labelledby="achievement-by-month"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2 p-4"
    >
      <SectionHeading
        id="achievement-by-month"
        title={title}
        more={
          toFill > 0 || !yearEnded ? (
            <span className="flex min-h-6 flex-wrap items-center gap-x-1.5 pointer-coarse:min-h-11">
              {t`KPIs needing actuals`}
              {data ? (
                <KpiMenu
                  divisionId={data.division.id}
                  year={data.year}
                  filter={{ needs_checkin: true }}
                  count={toFill}
                  heading={t`KPIs needing actuals`}
                  label={format.number(toFill)}
                />
              ) : (
                <SkeletonText width="1.5rem" className="h-4" />
              )}
            </span>
          ) : null
        }
      />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
        <div className="h-56 min-w-0">
          {!data ? (
            <SkeletonBlock className="h-full w-full rounded-lg" />
          ) : measured ? (
            <ScheduleChart
              points={months}
              label={title}
              actualLabel={t`Achievement`}
              expectedLabel={t`Expected`}
              tickText={percent}
            />
          ) : (
            <p className="grid h-full place-items-center text-sm text-muted-foreground">
              {t`No actuals yet`}
            </p>
          )}
        </div>
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 pointer-coarse:min-h-11">
          <Button
            variant="ghost"
            size="sm"
            className={cn("-ms-2.5 pointer-coarse:h-11", !measured && "invisible")}
            aria-expanded={asTable}
            aria-controls={TABLE_ID}
            onClick={() => setAsTable((shown) => !shown)}
          >
            {asTable ? t`Hide table` : t`Show table`}
          </Button>
          {fromTasks > 0 ? (
            <span className="text-xs text-muted-foreground">
              {plural(fromTasks, {
                one: "# KPI counted from tasks · Last month only",
                other: "# KPIs counted from tasks · Last month only",
              })}
            </span>
          ) : null}
        </div>
        <div id={TABLE_ID} hidden={!asTable || !measured}>
          <Table>
            <TableCaption className="sr-only">{title}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{t`Month`}</TableHead>
                <TableHead scope="col" className="text-end">{t`Achievement`}</TableHead>
                <TableHead scope="col" className="text-end">{t`Expected`}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {months.map((m) => (
                <TableRow key={m.key}>
                  <TableHead scope="row" className="font-normal">
                    {m.label}
                  </TableHead>
                  <TableCell className="text-end font-numeric tabular-nums">
                    {percent(m.actual)}
                  </TableCell>
                  <TableCell className="text-end font-numeric tabular-nums">
                    {percent(m.expected)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </section>
  );
}
