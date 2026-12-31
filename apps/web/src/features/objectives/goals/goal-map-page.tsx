import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate } from "@tanstack/react-router";

import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import { GoalMap } from "@/features/objectives/goal-map/goal-map";
import { GoalActionsProvider } from "@/features/objectives/goals/goal-actions";
import { useGoalArea } from "@/features/objectives/goals/goal-area";
import { GoalPanelHost } from "@/features/objectives/goals/goal-panel";
import { parseGoalStack } from "@/features/objectives/goals/goal-ref";
import { useGoalReveal } from "@/features/objectives/goals/goal-return";
import { useGoalTree } from "@/features/objectives/goals/goal-tree-queries";
import { GoalsFrame } from "@/features/objectives/goals/goals-frame";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { LoadMoreButton } from "@/shared/data-table/load-more";

const routeApi = getRouteApi("/_app/division/map");

function MapPending() {
  return (
    <div className="grid justify-items-center gap-15 p-6">
      <SkeletonBlock className="h-37.5 w-60 rounded-lg" />
      <div className="flex gap-5" aria-hidden="true">
        <SkeletonBlock className="h-37.5 w-60 rounded-lg max-md:hidden" />
        <SkeletonBlock className="h-37.5 w-60 rounded-lg" />
        <SkeletonBlock className="h-37.5 w-60 rounded-lg max-md:hidden" />
      </div>
      <LoadingStatus />
    </div>
  );
}

export function GoalMapPage() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const navigate = useNavigate();
  const access = useObjectiveAccess();
  const year = search.year ?? currentYear();
  const area = useGoalArea({ wholeOrganization: false });
  const { divisionId } = area;
  const detail = useDivisionDetail(divisionId ?? undefined);
  const tree = useGoalTree({ divisionId, year, enabled: divisionId !== null });
  const { reveal, show } = useGoalReveal();
  const { error, isPending, refetch } = tree.query;
  const [division] = tree.divisions;

  if ((!divisionId && !area.pending) || detail.isError)
    return <DivisionPageProblem title={t`Goals`} divisionId={divisionId} division={detail} />;

  const forget = (id: string) => {
    if (!parseGoalStack(search.show).some((ref) => ref.id === id)) return;
    void navigate({
      to: ".",
      search: ((prev: Record<string, unknown>) => ({ ...prev, show: undefined })) as never,
      replace: true,
      resetScroll: false,
    });
  };
  return (
    <GoalActionsProvider
      year={year}
      divisionId={divisionId}
      canCreate={access.canCreate(detail.data, year) === true}
      onCreated={(objective) => show(objective.id)}
      onDeleted={forget}
    >
      <GoalsFrame view={t`Map`} area={area} year={year} division={detail.data}>
        <GoalPanelHost source={{ divisions: tree.divisions, isPending }}>
          {division ? (
            <GoalMap
              key={`${division.id}/${year}`}
              division={division}
              year={year}
              reveal={reveal}
              corner={
                tree.paging.hasNextPage ? (
                  <LoadMoreButton {...tree.paging}>{t`Load more objectives`}</LoadMoreButton>
                ) : null
              }
            />
          ) : error ? (
            <div className="p-4">
              <ErrorState
                title={t`Goals couldn’t be loaded`}
                error={error}
                onRetry={() => void refetch()}
              />
            </div>
          ) : (
            <MapPending />
          )}
        </GoalPanelHost>
      </GoalsFrame>
    </GoalActionsProvider>
  );
}
