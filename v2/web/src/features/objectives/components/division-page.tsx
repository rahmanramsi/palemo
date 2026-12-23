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
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { PageTitleRow } from "@/shared/components/page-header-lead";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { detailHeadingClass } from "@/shared/detail/detail-page";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";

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
    <div className="grid gap-6 md:gap-8">
      <header className="grid min-w-0 grid-cols-1 gap-2">
        <PageTitleRow>
          <h1 id={PAGE_HEADING_ID} tabIndex={-1} className={detailHeadingClass}>
            {areaName}
          </h1>
        </PageTitleRow>
      </header>
      {!divisionId ? (
        <EmptyState kind="no-data" title={t`No division yet`} />
      ) : (
        <ErrorState
          error={division.error}
          title={t`Division couldn’t be loaded`}
          onRetry={() => void division.refetch()}
        />
      )}
    </div>
  );
}

function DivisionObjectivesPage() {
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const year = search.year ?? currentYear();
  const divisionId = useActiveDivisionId();
  const division = useDivisionDetail(divisionId ?? undefined);
  const mayManage = usePermissions()?.manage_objectives === true;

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
        permissionsPending={division.isPending && mayManage}
      />
    </DivisionFrame>
  );
}
