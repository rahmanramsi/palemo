import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";

import { useSession } from "@/app/session";
import { usePreviousNavArea, useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { PanelScroller } from "@/features/dashboard/panel/side-panel";
import { KpiView, useKpiObjective } from "@/features/objectives/components/kpi-view";
import { GoalActionsProvider } from "@/features/objectives/goals/goal-actions";
import { useGoalCrumb, useLongTitle } from "@/features/objectives/goals/goal-page-parts";
import { GoalPanelHost } from "@/features/objectives/goals/goal-panel";
import { parseGoalStack } from "@/features/objectives/goals/goal-ref";
import { useMissionSource } from "@/features/objectives/goals/goal-tree-queries";
import { useKpiPagePanels } from "@/features/objectives/kpi-panels";
import { useKpi } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { isRecordId } from "@/shared/detail/record-id";
import { DetailFallback } from "@/shared/detail/detail-states";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";

const routeApi = getRouteApi("/_app/kpis/$kpiId");

function BodyPending() {
  return (
    <>
      <div aria-hidden="true" className="grid gap-6">
        <SkeletonBlock className="h-24 w-full max-w-lg rounded-lg" />
        <SkeletonBlock className="h-14 w-full max-w-md rounded-lg" />
        <SkeletonBlock className="h-52 w-full rounded-lg" />
        <SkeletonBlock className="h-60 w-full rounded-lg" />
      </div>
      <LoadingStatus />
    </>
  );
}

export function KpiDetailPage() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { kpiId } = routeApi.useParams();
  const search = routeApi.useSearch();
  const query = useKpi(kpiId);
  const kpi = query.data;
  const { me } = useSession();
  const previousArea = usePreviousNavArea();
  const fromWork = previousArea === "/tasks" || previousArea === "/my-kpis" ? previousArea : null;
  const own = !kpi || kpi.pics.some((person) => person.id === me?.user.id);
  useSetOwnedNavArea(fromWork && own ? fromWork : "/division");

  const { objective, settled } = useKpiObjective(kpi?.objective_id);
  const year = objective?.year ?? currentYear();
  const goalCrumb = useGoalCrumb(
    kpi && objective ? { division_id: kpi.division_id, year } : undefined,
  );
  const objectiveCrumb: DetailCrumb[] = objective
    ? [
        {
          label: objective.name,
          link: { to: "/objectives/$objectiveId", params: { objectiveId: objective.id } },
        },
      ]
    : settled
      ? []
      : [{ ...goalCrumb, pending: true }];
  const crumbs = useOriginCrumbs(
    [goalCrumb, ...objectiveCrumb],
    kpi && objective?.division_name
      ? { id: kpi.division_id, name: objective.division_name }
      : undefined,
  );
  const asksMission = parseGoalStack(search.show).some(
    (ref) => ref.kind === "mission" || ref.kind === "division",
  );
  const source = useMissionSource(kpi?.division_id, year, asksMission);
  const panels = useKpiPagePanels();
  const longTitle = useLongTitle(kpi?.name ?? "");

  if (!kpi && (query.error || !isRecordId(kpiId)))
    return (
      <DetailFallback
        actions={false}
        query={query}
        validId={isRecordId(kpiId)}
        objectName={t`KPI`}
        errorTitle={t`KPI couldn’t be loaded`}
        unavailable={{
          title: t`KPI not available`,
          list: { label: t`Go to Goals`, link: { to: "/division" } },
        }}
      />
    );

  return (
    <GoalActionsProvider
      year={year}
      divisionId={kpi?.division_id ?? null}
      canCreate
      onDeleted={(id) => {
        if (id === kpiId && kpi)
          void navigate({
            to: "/objectives/$objectiveId",
            params: { objectiveId: kpi.objective_id },
            replace: true,
          });
      }}
    >
      <PageFrame
        title={kpi?.name ?? t`KPI`}
        documentTitle={kpi ? `${kpi.name} – ${t`KPIs`}` : undefined}
        pending={!kpi}
        crumbs={crumbs}
        body="fill"
      >
        <GoalPanelHost source={source}>
          <PanelScroller key={kpiId} name="kpi" className="@container/reader">
            <div className="w-full max-w-4xl">
              {kpi && settled ? (
                <KpiView
                  key={kpi.id}
                  kpi={kpi}
                  titled={longTitle}
                  panels={
                    search.kpi !== undefined
                      ? { ...panels, actual: { ...panels.actual, mode: undefined } }
                      : panels
                  }
                />
              ) : (
                <BodyPending />
              )}
            </div>
          </PanelScroller>
        </GoalPanelHost>
      </PageFrame>
    </GoalActionsProvider>
  );
}
