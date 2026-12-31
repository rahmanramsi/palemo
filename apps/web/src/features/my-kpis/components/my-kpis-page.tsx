import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";

import { NotFound } from "@/app/access-pages";
import { useActiveDivisionId } from "@/app/active-division";
import { GoalsTabs } from "@/app/shell/strategy/goals-tabs";
import { whenSwitchAllowed } from "@/app/shell/switch-guard";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useThisYear, YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { MyKpisSheet } from "@/features/my-kpis/components/my-kpis-sheet";
import { DivisionToolsMenu } from "@/features/objectives/goals/division-tools-menu";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { useDivisionDetail } from "@/features/objectives/queries";
import { PageFrame } from "@/shared/components/page-frame";
import { useListSearch } from "@/shared/data-table/use-list-search";

const routeApi = getRouteApi("/_app/my-kpis");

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
  const division = useDivisionDetail(divisionId || undefined).data;
  const shownYear = year ?? thisYear;
  return (
    <PageFrame
      title={t`Goals`}
      documentTitle={`${t`My KPIs`} – ${t`Goals`}`}
      body="fill"
      controls={
        <>
          <YearSelect
            year={shownYear}
            onChange={(next) =>
              whenSwitchAllowed(() =>
                list.setFilters({ year: next, kpi: undefined, at: undefined, checkin: undefined }),
              )
            }
            className="w-22 shrink-0 sm:w-24"
          />
          <ReadingGuide
            topics={[
              "achievement",
              ...(shownYear < thisYear ? (["late"] as const) : []),
              "kpi-actuals",
            ]}
          />
        </>
      }
      actions={
        <DivisionToolsMenu
          division={division}
          divisionId={divisionId}
          year={shownYear}
          activityValue="division"
        />
      }
      tabs={
        <div className="flex min-h-11 items-center border-b px-4">
          <GoalsTabs />
        </div>
      }
    >
      <MyKpisSheet key={divisionId} divisionId={divisionId} year={shownYear} />
    </PageFrame>
  );
}
