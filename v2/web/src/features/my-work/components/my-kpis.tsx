// My work › "My KPIs {year}" (PLAN §4, F4; coordinator decision 2026-12-14): every KPI the caller
// is PIC of in the current year (`GET /kpis?pic_id=me&year=`), so a PIC always finds their KPIs
// from My work, also when nothing is due. Rendered BELOW the task feed and only once the list is
// known and not empty: it never pushes the tasks down and appears without shifting anything (CLS).
// "KPIs to update" (above the feed) stays the action list; this section is the reference list
// (research kpi-okr-apps.md: WorkBoard "Updates needed" vs "My KRs", Spider "Update KPIs" vs
// "My KPIs"). Every value is the API's (achievement, risk_status, needs_checkin, checkin_overdue).
import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Button } from "@/components/ui/button";
import { DuePeriod } from "@/features/my-work/components/kpis-to-update";
import {
  KpiCheckinState,
  KpiLastCheckinTrend,
  KpiRisk,
  KpiScore,
} from "@/features/objectives/components/kpi-cells";
import { ErrorState } from "@/shared/async/error-state";
import { LoadMoreButton } from "@/shared/data-table/load-more";
import { KpiLink } from "@/shared/display/kpi-link";
import { cn } from "@/shared/lib/utils";

/** Check-in KPIs the caller may fill (PIC: always; display hint only, the API decides). */
export function canAddCheckin(kpi: Kpi) {
  return kpi.actual_source_v2 === "checkins" && kpi.permissions?.can_checkin !== false;
}

// One column per value from md; below md each row is a card with labelled values (no table, no
// horizontal scroll at 360 px).
const rowGrid =
  "md:grid-cols-[minmax(0,1fr)_10rem_minmax(0,11rem)_8rem_9.5rem] md:items-center md:gap-x-4";

function Cell({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] items-center gap-2 md:block",
        className,
      )}
    >
      {/* The column header names it from md (visual only); screen readers always hear the label. */}
      <span className="text-sm text-muted-foreground md:sr-only">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * Period of the latest check-in (`last_checkin_period`; entry date in its tooltip) with the trend
 * against the check-in before it (`trend`, both the API's).
 */
function LastCheckin({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.actual_source_v2 !== "checkins") return <span className="text-muted-foreground">–</span>;
  return <KpiLastCheckinTrend kpi={kpi} empty={t`No check-in`} className="text-sm" />;
}

/**
 * When "Load more KPIs" loads the last page the button unmounts and focus would fall to <body>
 * (WCAG 2.4.3): move it to the first newly loaded KPI link instead (BR-3).
 */
function useFocusAfterLastPage(count: number, hasNextPage: boolean, isFetching: boolean) {
  const listRef = useRef<HTMLUListElement>(null);
  /** Row count when "Load more" was pressed; null when no load is pending. */
  const from = useRef<number | null>(null);
  useEffect(() => {
    const start = from.current;
    if (start === null || isFetching || count <= start) return;
    from.current = null;
    if (hasNextPage) return; // the button is still there and keeps focus
    const active = document.activeElement;
    if (active && active !== document.body) return;
    listRef.current?.children[start]?.querySelector<HTMLElement>("a[href]")?.focus();
  }, [count, hasNextPage, isFetching]);
  return {
    listRef,
    markLoad: () => {
      from.current = count;
    },
  };
}

export function MyKpis({
  year,
  items,
  error,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  onRetry,
  onCheckin,
}: {
  year: number;
  items: readonly KpiWithObjective[];
  error: unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  onRetry: () => void;
  onCheckin: (kpiId: string) => void;
}) {
  const { t } = useLingui();
  const { listRef, markLoad } = useFocusAfterLastPage(
    items.length,
    hasNextPage,
    isFetchingNextPage,
  );
  if (error && items.length === 0) {
    return <ErrorState error={error} title={t`KPIs couldn’t be loaded`} onRetry={onRetry} />;
  }
  if (items.length === 0) return null;
  const achievement = t`Achievement`;
  const risk = t`Risk`;
  const lastCheckin = t`Last check-in`;
  const checkinPeriod = t`Check-in period`;
  return (
    <section aria-labelledby="my-kpis-heading" className="grid gap-3">
      {/* No count after the heading: next to the year it read as a second number, and while
          pages remain there is no total (the list API sends none; BR-2, JR4-08). */}
      <h2 id="my-kpis-heading" className="font-heading text-lg font-semibold">
        {t`My KPIs ${year}`}
      </h2>
      <div className="rounded-xl border bg-card">
        <div
          aria-hidden="true"
          className={cn("hidden border-b px-3 py-2 text-sm text-muted-foreground md:grid", rowGrid)}
        >
          <span>{t`KPI`}</span>
          <span>{achievement}</span>
          <span>{risk}</span>
          <span>{lastCheckin}</span>
          <span />
        </div>
        <ul ref={listRef} className="grid grid-cols-1 divide-y">
          {items.map(({ kpi, objective }) => {
            const name = kpi.name;
            return (
              <li key={kpi.id} className={cn("grid gap-2 p-3", rowGrid)}>
                <div className="grid min-w-0 gap-1">
                  <KpiLink kpiId={kpi.id} className="font-medium">
                    {kpi.name}
                  </KpiLink>
                  <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                    {objective.name}
                  </span>
                </div>
                <Cell label={achievement}>
                  <KpiScore kpi={kpi} />
                </Cell>
                <Cell label={risk}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <KpiRisk kpi={kpi} />
                    <KpiCheckinState kpi={kpi} />
                  </div>
                  {/* The period to fill sits with "Check-in late"/"Needs check-in", labelled as
                      such, not under "Last check-in" where it read as that period (JR5-04). */}
                  {kpi.needs_checkin ? <DuePeriod kpi={kpi} label={checkinPeriod} /> : null}
                </Cell>
                <Cell label={lastCheckin}>
                  <LastCheckin kpi={kpi} />
                </Cell>
                <div className="flex md:justify-end">
                  {canAddCheckin(kpi) ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onCheckin(kpi.id)}
                      aria-label={t`Add check-in for ${name}`}
                      className="pointer-coarse:h-11"
                    >
                      <PlusIcon aria-hidden="true" data-icon="inline-start" />
                      {t`Add check-in`}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <LoadMoreButton
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={() => {
          markLoad();
          return fetchNextPage();
        }}
      >
        {t`Load more KPIs`}
      </LoadMoreButton>
    </section>
  );
}
