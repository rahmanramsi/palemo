import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";

import { useActiveDivisionId } from "@/app/active-division";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { DivisionObjectives } from "@/features/objectives/components/division-objectives";
import { useDivisionArea, useDivisionAreaLabel } from "@/features/objectives/division-area";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { DetailUnavailable } from "@/shared/detail/detail-states";

const routeApi = getRouteApi("/_app/division/");

export function DivisionPage() {
  return <DivisionObjectivesPage />;
}

export function DivisionPageProblem({
  divisionId,
  division,
}: {
  divisionId: string | null;
  division: { error: unknown; refetch: () => unknown };
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const areaName = i18n._(useDivisionAreaLabel());
  if (divisionId && isUnavailableError(division.error)) {
    return (
      <DetailUnavailable
        title={t`Division not available`}
        list={{
          label: t`Go to ${areaName}`,
          link: divisionArea.to === "/org" ? { to: "/org" } : { to: "/" },
        }}
      />
    );
  }
  return (
    <PageFrame title={areaName}>
      {!divisionId ? (
        <EmptyState kind="no-data" title={t`No division yet`} />
      ) : (
        <ErrorState
          error={division.error}
          title={t`Division couldn’t be loaded`}
          onRetry={() => void division.refetch()}
        />
      )}
    </PageFrame>
  );
}

function DivisionObjectivesPage() {
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const year = search.year ?? currentYear();
  const divisionId = useActiveDivisionId();
  const division = useDivisionDetail(divisionId ?? undefined);

  if (!divisionId || division.isError)
    return <DivisionPageProblem divisionId={divisionId} division={division} />;

  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section="objectives"
      year={search.year}
    >
      <DivisionObjectives
        key={divisionId}
        division={division.data}
        divisionId={divisionId}
        year={year}
        canCreate={access.canCreate(division.data, year)}
        canManage={access.canManage(division.data)}
        canEditMissions={access.canEditStatement(division.data)}
      />
    </DivisionFrame>
  );
}
