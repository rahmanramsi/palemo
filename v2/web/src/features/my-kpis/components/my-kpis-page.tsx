import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { NotFound } from "@/app/access-pages";
import { useActiveDivisionId } from "@/app/active-division";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { toast } from "@/components/ui/toast-manager";
import { useThisYear, YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { EntrySaveBar } from "@/features/my-kpis/components/entry-save-bar";
import { EntryTable } from "@/features/my-kpis/components/entry-table";
import { OtherKpis } from "@/features/my-kpis/components/other-kpis";
import { canFill, withoutDueRow } from "@/features/my-kpis/entry-state";
import { useDueKpis, useOtherKpis } from "@/features/my-kpis/queries";
import { useEntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { PageHeaderLead } from "@/shared/components/page-header-lead";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { cn } from "@/shared/lib/utils";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";

const routeApi = getRouteApi("/_app/my-kpis");
const rememberedParams = ["year"] as const;

export function MyKpisPage() {
  const inNav = useRoleHasArea("/my-kpis");
  if (!inNav) return <NotFound embedded />;
  return <MyKpisContent />;
}

function MyKpisContent() {
  const { year } = routeApi.useSearch();
  useRememberListSearch(rememberedParams);
  const { t } = useLingui();
  const list = useListSearch();
  const thisYear = useThisYear();
  const divisionId = useActiveDivisionId() ?? "";
  const shownYear = year ?? thisYear;
  return (
    <div
      data-slot="my-kpis-frame"
      className="-mx-4 -mt-6 min-w-0 md:-mx-[clamp(28px,5vw,72px)] md:-mt-9"
    >
      <div
        data-slot="my-kpis-top-bar"
        className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4"
      >
        <PageHeaderLead />
        <h1
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          className="line-clamp-1 min-w-0 flex-1 text-sm/5 font-semibold sm:text-base"
        >
          {t`My KPIs`}
        </h1>
        <YearSelect
          year={shownYear}
          onChange={(next) => list.setFilters({ year: next, kpi: undefined, checkin: undefined })}
          className="w-24 shrink-0"
        />
      </div>
      <div className="px-4 pt-4">
        <MyKpisSheet
          key={`${divisionId}|${shownYear}`}
          year={shownYear}
          current={shownYear === thisYear}
        />
      </div>
    </div>
  );
}

function useLandOnRow({
  ready,
  hasMore,
  loadMore,
  openEarly,
}: {
  ready: boolean;
  hasMore: boolean;
  loadMore: () => void;
  openEarly: (kpiId: string) => boolean;
}) {
  const { kpi, checkin } = routeApi.useSearch();
  const navigate = useNavigate();
  useEffect(() => {
    if (!checkin || !ready) return;
    const wanted = checkin === "new" ? kpi : undefined;
    const row = wanted
      ? document.querySelector<HTMLElement>(`[data-entry-kpi="${wanted}"]`)
      : document.querySelector<HTMLElement>("[data-entry-section]");
    if (wanted && !row && hasMore) {
      loadMore();
      return;
    }
    if (wanted && !row) {
      void navigate({
        to: "/kpis/$kpiId",
        params: { kpiId: wanted },
        search: { checkin: "new" },
        replace: true,
      });
      return;
    }
    const input = row?.querySelector<HTMLElement>("[data-entry-input]");
    if (!input && wanted && openEarly(wanted)) return;
    row?.scrollIntoView({ block: "center" });
    (input ?? row?.querySelector<HTMLElement>("a[href]"))?.focus({ preventScroll: true });
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, kpi: undefined, checkin: undefined }),
      replace: true,
      resetScroll: false,
    });
  });
}

function MyKpisSheet({ year, current }: { year: number; current: boolean }) {
  const { t } = useLingui();
  const dueQuery = useDueKpis(current ? undefined : year);
  const otherQuery = useOtherKpis(year);
  const due = flattenPages(dueQuery.data);
  const others = [...withoutDueRow(due, year), ...flattenPages(otherQuery.data)];
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sheet = useEntrySheet({
    due,
    others,
    onSaved: (count) =>
      toast.add({
        type: "success",
        title: plural(count, { one: "# actual saved", other: "# actuals saved" }),
      }),
    onNothingLeft: () => headingRef.current?.focus(),
  });
  const loading = dueQuery.isPending || otherQuery.isPending;
  const replacing = dueQuery.isPlaceholderData || otherQuery.isPlaceholderData;
  const error = dueQuery.error ?? otherQuery.error;
  const failed = Boolean(error) && (!dueQuery.data || !otherQuery.data);
  useLandOnRow({
    ready: !loading && !replacing && !failed,
    hasMore: dueQuery.hasNextPage || otherQuery.hasNextPage,
    loadMore: () => {
      if (dueQuery.hasNextPage && !dueQuery.isFetching) void dueQuery.fetchNextPage();
      if (otherQuery.hasNextPage && !otherQuery.isFetching) void otherQuery.fetchNextPage();
    },
    openEarly: (kpiId) => {
      const target = sheet.earlyOf(kpiId);
      if (target) sheet.openEarly(target.key);
      return target !== undefined;
    },
  });

  if (failed) {
    return (
      <ErrorState
        error={error}
        title={t`KPIs couldn’t be loaded`}
        onRetry={() => {
          void dueQuery.refetch();
          void otherQuery.refetch();
        }}
      />
    );
  }
  if (loading) {
    return (
      <>
        <div className="grid max-w-[67.5rem] gap-4" aria-hidden="true">
          <SkeletonBlock className="h-7 w-32 rounded-lg" />
          <SkeletonBlock className="h-64 w-full rounded-lg" />
        </div>
        <LoadingStatus label={t`Loading KPIs…`} />
      </>
    );
  }
  if (sheet.rows.length === 0 && others.length === 0) {
    return <EmptyState title={t`No KPIs in ${year}`} />;
  }
  const usesPeriodActuals = others.some(
    ({ kpi }) => kpi.actual_source === "checkins" && canFill(kpi),
  );
  return (
    <div
      {...sheet.containerProps}
      inert={replacing}
      aria-busy={replacing || undefined}
      className={cn(
        "grid max-w-[67.5rem] grid-cols-1 gap-8 transition-opacity [overflow-anchor:none]",
        replacing ? "opacity-60" : null,
      )}
    >
      <EntryTable sheet={sheet} allFilled={current && usesPeriodActuals} headingRef={headingRef} />
      <LoadMoreButton
        hasNextPage={dueQuery.hasNextPage}
        isFetchingNextPage={dueQuery.isFetchingNextPage}
        fetchNextPage={() => dueQuery.fetchNextPage()}
      >
        {t`Load more KPIs`}
      </LoadMoreButton>
      <OtherKpis
        items={others}
        sheet={sheet}
        more={
          <LoadMoreButton
            hasNextPage={otherQuery.hasNextPage}
            isFetchingNextPage={otherQuery.isFetchingNextPage}
            fetchNextPage={() => otherQuery.fetchNextPage()}
          >
            {t`Load more KPIs`}
          </LoadMoreButton>
        }
      />
      {sheet.hasInputs ? <EntrySaveBar sheet={sheet} /> : null}
      <DiscardChangesGuard dirty={sheet.dirty} />
    </div>
  );
}
