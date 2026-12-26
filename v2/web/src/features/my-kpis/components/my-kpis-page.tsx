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
import { MyScore } from "@/features/scores/components/my-score";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { PageFrame } from "@/shared/components/page-frame";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { cn } from "@/shared/lib/utils";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";

const routeApi = getRouteApi("/_app/my-kpis");

type YearLocation = { pathname: string; search: unknown };

const yearOf = ({ search }: YearLocation) => (search as { year?: number }).year;

const changesOnlyYear = (current: YearLocation, next: YearLocation) =>
  current.pathname === next.pathname && yearOf(current) !== yearOf(next);

export function MyKpisPage() {
  const inNav = useRoleHasArea("/my-kpis");
  if (!inNav) return <NotFound embedded />;
  return <MyKpisContent />;
}

function MyKpisContent() {
  const { year } = routeApi.useSearch();
  const { t } = useLingui();
  const list = useListSearch();
  const thisYear = useThisYear();
  const divisionId = useActiveDivisionId() ?? "";
  const shownYear = year ?? thisYear;
  return (
    <PageFrame
      title={t`My KPIs`}
      controls={
        <YearSelect
          year={shownYear}
          onChange={(next) => list.setFilters({ year: next, kpi: undefined, checkin: undefined })}
          className="w-24 shrink-0"
        />
      }
    >
      <MyScore year={shownYear} />
      <MyKpisSheet key={divisionId} year={shownYear} />
    </PageFrame>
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

function MyKpisSheet({ year }: { year: number }) {
  const { t } = useLingui();
  const dueQuery = useDueKpis();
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
  const nothingShown = sheet.rows.length === 0 && others.length === 0;
  const loading =
    dueQuery.isPending || otherQuery.isPending || (nothingShown && otherQuery.isPlaceholderData);
  const othersReplaced = otherQuery.isPlaceholderData;
  const error = dueQuery.error ?? otherQuery.error;
  const failed = Boolean(error) && (!dueQuery.data || !otherQuery.data);
  useLandOnRow({
    ready: !loading && !othersReplaced && !failed,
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
        <div className={cn(cardClass, "grid gap-4 p-4")} aria-hidden="true">
          <SkeletonBlock className="h-6 w-32 rounded-lg" />
          <SkeletonBlock className="h-56 w-full rounded-lg" />
        </div>
        <LoadingStatus label={t`Loading KPIs…`} />
      </>
    );
  }
  if (nothingShown) {
    return <EmptyState title={t`No KPIs in ${year}`} />;
  }
  const usesPeriodActuals = others.some(
    ({ kpi }) => kpi.actual_source === "checkins" && canFill(kpi),
  );
  return (
    <div
      {...sheet.containerProps}
      className="@container/kpis grid grid-cols-1 gap-4 [overflow-anchor:none]"
    >
      <EntryTable sheet={sheet} allFilled={usesPeriodActuals} headingRef={headingRef} />
      <LoadMoreButton
        hasNextPage={dueQuery.hasNextPage}
        isFetchingNextPage={dueQuery.isFetchingNextPage}
        fetchNextPage={() => dueQuery.fetchNextPage()}
      >
        {t`Load more KPIs`}
      </LoadMoreButton>
      <div
        inert={othersReplaced}
        aria-busy={othersReplaced || undefined}
        className={cn(
          "grid grid-cols-1 transition-opacity empty:hidden",
          othersReplaced ? "opacity-60" : null,
        )}
      >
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
      </div>
      {sheet.hasInputs ? <EntrySaveBar sheet={sheet} /> : null}
      <DiscardChangesGuard dirty={sheet.dirty} allows={changesOnlyYear} />
    </div>
  );
}
