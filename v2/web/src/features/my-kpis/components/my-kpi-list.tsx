import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Button } from "@/components/ui/button";
import { DuePeriod } from "@/features/my-kpis/components/kpis-to-update";
import {
  KpiCheckinState,
  KpiLastCheckinTrend,
  KpiRisk,
  KpiScore,
} from "@/features/objectives/components/kpi-cells";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadMoreButton } from "@/shared/data-table/load-more";
import { KpiLink } from "@/shared/display/kpi-link";
import { cn } from "@/shared/lib/utils";

export function canAddCheckin(kpi: Kpi) {
  return kpi.actual_source_v2 === "checkins" && kpi.permissions?.can_checkin !== false;
}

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
      <span className="text-sm text-muted-foreground md:sr-only">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function LastCheckin({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.actual_source_v2 !== "checkins") return <span className="text-muted-foreground">–</span>;
  return <KpiLastCheckinTrend kpi={kpi} empty={t`No actual`} className="text-sm" />;
}

function useFocusAfterLastPage(count: number, hasNextPage: boolean, isFetching: boolean) {
  const listRef = useRef<HTMLUListElement>(null);
  const from = useRef<number | null>(null);
  useEffect(() => {
    const start = from.current;
    if (start === null || isFetching || count <= start) return;
    from.current = null;
    const loadMoreButtonStillHoldsFocus = hasNextPage;
    if (loadMoreButtonStillHoldsFocus) return;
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

export function MyKpiList({
  year,
  yearControl,
  items,
  listedAboveIds,
  error,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  onRetry,
  onCheckin,
}: {
  year: number;
  yearControl: ReactNode;
  items: readonly KpiWithObjective[];
  listedAboveIds: ReadonlySet<string>;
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
  const achievement = t`Achievement`;
  const risk = t`Risk`;
  const lastCheckin = t`Last actual`;
  const checkinPeriod = t`Period to fill`;
  return (
    <section aria-labelledby="my-kpis-heading" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-end gap-3">
        <h2 id="my-kpis-heading" className="sr-only">
          {t`KPIs ${year}`}
        </h2>
        {yearControl}
      </div>
      {error && items.length === 0 ? (
        <ErrorState error={error} title={t`KPIs couldn’t be loaded`} onRetry={onRetry} />
      ) : items.length === 0 ? (
        <EmptyState title={t`No KPIs in ${year}`} />
      ) : (
        <div className="rounded-xl border bg-card">
          <div
            aria-hidden="true"
            className={cn(
              "hidden border-b px-3 py-2 text-sm md:px-4 text-muted-foreground md:grid",
              rowGrid,
            )}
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
              const listedAbove = listedAboveIds.has(kpi.id);
              return (
                <li key={kpi.id} className={cn("grid gap-2 p-3 md:px-4", rowGrid)}>
                  <div className="grid min-w-0 gap-1">
                    <KpiLink kpiId={kpi.id} className="font-medium">
                      {kpi.name}
                    </KpiLink>
                    <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                      {objective.name}
                    </span>
                  </div>
                  <Cell
                    label={achievement}
                    {...(kpi.monitoring ? { className: "max-md:hidden" } : {})}
                  >
                    <KpiScore kpi={kpi} />
                  </Cell>
                  <Cell label={risk}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <KpiRisk kpi={kpi} />
                      {listedAbove ? null : <KpiCheckinState kpi={kpi} />}
                    </div>
                    {kpi.needs_checkin && !listedAbove ? (
                      <DuePeriod kpi={kpi} label={checkinPeriod} />
                    ) : null}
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
                        aria-label={t`Record actual for ${name}`}
                        className="pointer-coarse:h-11"
                      >
                        <PlusIcon aria-hidden="true" data-icon="inline-start" />
                        {t`Record actual`}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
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
