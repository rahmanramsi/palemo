import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { UsersIcon } from "lucide-react";

import { Forbidden } from "@/app/access-pages";

import { buttonVariants } from "@/components/ui/button";
import {
  AsOfLine,
  DashboardError,
  isPageForbidden,
  useThisYear,
} from "@/features/dashboard/components/dashboard-controls";
import { DivisionSummary } from "@/features/dashboard/components/division-summary";
import { DivisionTopLists } from "@/features/dashboard/components/division-top-lists";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { AchievementByMonth } from "@/features/dashboard/components/achievement-by-month";
import { YearObjectives } from "@/features/dashboard/components/year-objectives";
import { YearProjects } from "@/features/dashboard/components/year-projects";
import { useDivisionPeopleScores } from "@/features/scores/queries";
import { PeopleScores } from "@/features/scores/components/people-scores";
import { cn } from "@/shared/lib/utils";
import { OverviewFrame } from "@/features/dashboard/components/overview-frame";
import { prefetchWorkload, useDashboardDivision } from "@/features/dashboard/queries";
import { LoadingStatus } from "@/shared/async/skeletons";
import type { DetailCrumb } from "@/shared/detail/detail-page";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { cardClass } from "@/shared/components/card";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";

const routeApi = getRouteApi("/_app/overview/");

export function DashboardDivisionPage({ divisionId }: { divisionId: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const isMobile = useIsMobile();
  const thisYear = useThisYear();
  const year = search.year ?? thisYear;
  const yearEnded = year < thisYear;
  const query = useDashboardDivision(divisionId, year);
  useDivisionPeopleScores(divisionId, year);
  const data = query.data?.division.id === divisionId ? query.data : undefined;
  const busy = query.isPlaceholderData;
  const knownName = useDivisionLookup().data?.byId.get(divisionId)?.name;
  const heading = data?.division.name ?? knownName;
  useRecordPageDocumentTitle(heading, t`Performance`);

  const crumbs: DetailCrumb[] = [
    { label: t`Performance`, link: { to: "/overview", search: { year: search.year } } },
  ];

  if (isPageForbidden(query.error, data !== undefined)) return <Forbidden embedded />;
  if (query.error && !data)
    return (
      <OverviewFrame
        year={year}
        title={t`Division performance`}
        crumbs={crumbs}
        scrollName="division-performance"
      >
        <DashboardError
          error={query.error}
          onRetry={() => void query.refetch()}
          title={t`Division performance couldn’t be loaded`}
        />
      </OverviewFrame>
    );

  const title = heading !== undefined ? t`${heading} performance` : t`Division performance`;
  const outdated = data && data.as_of !== todayInZone(format.timeZone);

  return (
    <OverviewFrame
      year={year}
      title={title}
      pending={heading === undefined}
      crumbs={crumbs}
      scrollName="division-performance"
      guide={
        <ReadingGuide
          topics={[
            "division-score",
            ...(yearEnded ? (["late"] as const) : (["expected", "late-projects"] as const)),
            "kpi-actuals",
            "personal-score",
          ]}
        />
      }
      lead={
        yearEnded || isMobile ? null : (
          <WorkloadLink
            divisionId={divisionId}
            className="active:scale-[0.97] pointer-coarse:h-11"
          />
        )
      }
    >
      {data ? null : <LoadingStatus />}
      <div className="@container/report grid grid-cols-[minmax(0,1fr)] gap-6">
        {outdated ? <AsOfLine data={data} /> : null}
        <div
          aria-busy={busy || undefined}
          className={cn(
            cardClass,
            "grid grid-cols-[minmax(0,1fr)] transition-opacity @3xl/report:grid-cols-[18.75rem_minmax(0,1fr)]",
            busy && "opacity-60",
          )}
        >
          <DivisionSummary
            data={data}
            divisionId={divisionId}
            year={year}
            chosenYear={search.year}
            yearEnded={yearEnded}
            footer={
              isMobile && !yearEnded ? (
                <WorkloadLink divisionId={divisionId} className="mt-3 h-11 w-full" />
              ) : null
            }
          />
          <AchievementByMonth data={data} yearEnded={yearEnded} />
        </div>
        <YearObjectives data={data} yearEnded={yearEnded} />
        {data ? (
          <>
            {yearEnded ? (
              <YearProjects query={query} data={data} />
            ) : (
              <DivisionTopLists query={query} data={data} />
            )}
            <PeopleScores divisionId={divisionId} year={year} yearEnded={yearEnded} />
          </>
        ) : null}
      </div>
    </OverviewFrame>
  );
}

function WorkloadLink({ divisionId, className }: { divisionId: string; className: string }) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const prefetch = () => prefetchWorkload(queryClient, { division_id: divisionId });
  return (
    <Link
      to="/workload"
      search={{ division_id: divisionId }}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      className={buttonVariants({ variant: "outline", className })}
    >
      <UsersIcon aria-hidden="true" data-icon="inline-start" />
      {t`Weekly workload`}
    </Link>
  );
}
