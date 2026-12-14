// Division › KPIs › "By period" (PLAN §4, R7; contract-web.md §C): KPI × periods of the year like
// the owner's "KPI Utama" sheet. One request per page (`GET /kpis?include_periods=true`). Columns
// are the 12 months; a quarterly period spans its 3 months and a yearly one all 12, so every value
// sits under the months it covers. Cells show the period's check-in value as the API sends it; the
// period the KPI must fill now (`due_period_start`) is marked "Due" or "Late" (API flags). The
// table scrolls inside its own focusable region with the KPI column frozen (UX §9.6).
import { useLingui } from "@lingui/react/macro";
import { ClockIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiPeriodValue } from "@/api/generated/model/kpiPeriodValue";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Link } from "@tanstack/react-router";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { CursorPagination } from "@/shared/data-table/cursor-pagination";
import type { ListPage } from "@/shared/data-table/types";
import { KpiLink } from "@/shared/display/kpi-link";
import { StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { monitoringLabel } from "@/features/objectives/labels";
import { useLingui as useLinguiRuntime } from "@lingui/react";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Columns (months) a period covers, from its start and end dates (YYYY-MM-DD). */
function monthSpan(p: KpiPeriodValue): { first: number; span: number } {
  const first = Number(p.period.start.slice(5, 7));
  const last = Number(p.period.end.slice(5, 7));
  return { first, span: Math.max(1, last - first + 1) };
}

const stickyCol =
  "sticky left-0 z-10 bg-card shadow-[1px_0_0_var(--color-border)] min-w-40 max-w-40 sm:min-w-64 sm:max-w-64";
const cellClass = "border-b px-2 py-2 align-top";

function PeriodCell({ kpi, value }: { kpi: Kpi; value: KpiPeriodValue }) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const label = periodText(value.period.label, true);
  const due = kpi.due_period_start === value.period.start && kpi.needs_checkin;
  const checkin = value.checkin;
  return (
    <span className="grid justify-items-end gap-1">
      {checkin ? (
        <span className="font-numeric tabular-nums" title={label}>
          {format.number(checkin.value)}
        </span>
      ) : (
        <span className="text-muted-foreground" title={label}>
          <span aria-hidden="true">–</span>
          <span className="sr-only">{t`No check-in`}</span>
        </span>
      )}
      {due ? (
        kpi.checkin_overdue ? (
          <StatusBadge tone="late" icon={ClockIcon}>
            {t`Late`}
          </StatusBadge>
        ) : (
          <StatusBadge tone="at_risk" icon={ClockIcon}>
            {t`Due`}
          </StatusBadge>
        )
      ) : null}
    </span>
  );
}

function KpiRowHeader({ row }: { row: KpiWithObjective }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const kpi = row.kpi;
  const unit = kpi.unit.trim();
  return (
    <span className="grid gap-2 text-left font-normal">
      <KpiLink kpiId={kpi.id} className="font-medium">
        {kpi.name}
      </KpiLink>
      <Link
        to="/objectives/$objectiveId"
        params={{ objectiveId: row.objective.id }}
        className="text-xs [overflow-wrap:anywhere] text-muted-foreground underline-offset-4 hover:underline focus-visible:underline"
      >
        {row.objective.name}
      </Link>
      <span className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        {unit ? (
          <span>
            {t`Unit`} <span className="text-foreground">{unit}</span>
          </span>
        ) : null}
        {kpi.monitoring ? <span>{i18n._(monitoringLabel)}</span> : null}
      </span>
    </span>
  );
}

/** True while the element's content is wider than its box (focusable scroll region, WCAG 2.1.1). */
function useOverflowsX(el: HTMLElement | null): boolean {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    if (!el) return;
    const measure = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, [el]);
  return overflows;
}

export function DivisionKpiPeriodsTable({
  year,
  query,
  empty,
}: {
  year: number;
  query: {
    data: ListPage<KpiWithObjective> | undefined;
    error: unknown;
    isPending: boolean;
    isPlaceholderData: boolean;
    refetch: () => unknown;
  };
  empty: ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const overflows = useOverflowsX(scroller);
  const caption = t`KPIs ${year} by period`;
  const rows = query.data?.items ?? [];

  if (query.error && !query.data) {
    return (
      <ErrorState
        error={query.error}
        title={t`KPIs couldn’t be loaded`}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (!query.isPending && rows.length === 0) return <>{empty}</>;

  const monthHeader = (m: number) => periodText(`${year}-${String(m).padStart(2, "0")}`);
  const skeletonRows = query.isPending ? 5 : 0;

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
      <div
        ref={setScroller}
        role="region"
        aria-label={caption}
        {...(overflows ? { tabIndex: 0 } : {})}
        className={cn(
          "relative overflow-x-auto rounded-xl border bg-card transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          query.isPlaceholderData && "opacity-60",
        )}
        aria-busy={query.isPending || query.isPlaceholderData || undefined}
      >
        <table className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className={cn(cellClass, stickyCol, "text-left font-medium")}>
                {t`KPI`}
              </th>
              {MONTHS.map((m) => (
                <th
                  key={m}
                  scope="col"
                  className={cn(cellClass, "min-w-14 text-right font-medium whitespace-nowrap")}
                >
                  {monthHeader(m)}
                </th>
              ))}
              <th
                scope="col"
                className={cn(cellClass, "min-w-20 text-right font-medium whitespace-nowrap")}
              >
                {t`Actual`}
              </th>
              <th
                scope="col"
                className={cn(cellClass, "min-w-20 text-right font-medium whitespace-nowrap")}
              >
                {t`Target`}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const kpi = row.kpi;
              const periods = kpi.periods ?? [];
              const cells: ReactNode[] = [];
              let month = 1;
              for (const p of periods) {
                const { first, span } = monthSpan(p);
                if (first > month) {
                  cells.push(
                    <td key={`gap-${month}`} colSpan={first - month} className={cellClass} />,
                  );
                }
                cells.push(
                  <td
                    key={p.period.start}
                    colSpan={span}
                    className={cn(
                      cellClass,
                      "text-right",
                      span > 1 && "border-l border-l-border/60",
                    )}
                  >
                    <PeriodCell kpi={kpi} value={p} />
                  </td>,
                );
                month = first + span;
              }
              if (month <= 12) {
                cells.push(<td key="gap-end" colSpan={13 - month} className={cellClass} />);
              }
              return (
                <tr key={kpi.id} className="h-16">
                  <th scope="row" className={cn(cellClass, stickyCol)}>
                    <KpiRowHeader row={row} />
                  </th>
                  {cells}
                  <td className={cn(cellClass, "text-right font-numeric tabular-nums")}>
                    {kpi.actual === null ? (
                      <span className="text-muted-foreground">–</span>
                    ) : (
                      format.number(kpi.actual)
                    )}
                  </td>
                  <td className={cn(cellClass, "text-right font-numeric tabular-nums")}>
                    {kpi.target_value === null ? (
                      <span className="text-muted-foreground">{t`None`}</span>
                    ) : (
                      format.number(kpi.target_value)
                    )}
                  </td>
                </tr>
              );
            })}
            {Array.from({ length: skeletonRows }, (_, i) => (
              <tr key={`s${i}`} aria-hidden="true" className="h-16">
                <td className={cn(cellClass, stickyCol)}>
                  <SkeletonText width="10rem" />
                </td>
                {Array.from({ length: 14 }, (_, j) => (
                  <td key={j} className={cellClass}>
                    <SkeletonText width="2.5rem" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {query.isPending ? <LoadingStatus /> : null}
      <CursorPagination
        nextCursor={query.data?.next_cursor}
        prevCursor={query.data?.prev_cursor}
        busy={query.isPlaceholderData}
        label={t`KPI pages`}
      />
    </div>
  );
}
