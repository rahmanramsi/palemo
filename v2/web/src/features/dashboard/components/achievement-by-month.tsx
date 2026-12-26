import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import { ActiveDivisionLink } from "@/app/active-division";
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
import { SectionHeading } from "@/features/dashboard/components/section-heading";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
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
    <section aria-labelledby="achievement-by-month" className="grid min-w-0 content-start gap-3">
      <SectionHeading
        id="achievement-by-month"
        title={title}
        more={
          data && (toFill > 0 || !yearEnded) ? (
            <span>
              {t`KPIs needing actuals`}{" "}
              <ActiveDivisionLink
                divisionId={data.division.id}
                to="/division/kpis"
                search={{ from: "overview", year: data.year, needs_checkin: true }}
                className="font-numeric font-medium text-foreground tabular-nums underline underline-offset-4"
              >
                {format.number(toFill)}
              </ActiveDivisionLink>
            </span>
          ) : null
        }
      />
      <div className={cn(cardClass, "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 p-3 sm:p-4")}>
        <div className="h-64 min-w-0">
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
            className={cn("pointer-coarse:h-11", !measured && "invisible")}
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
