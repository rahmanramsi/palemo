import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Navigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { DivisionList } from "@/features/objectives/components/division-list";
import { DivisionObjectives } from "@/features/objectives/components/division-objectives";
import {
  DivisionSwitcher,
  useDivisionChoice,
  type DivisionChoice,
} from "@/features/objectives/components/division-switchers";
import { useDivisionArea, useDivisionAreaLabel } from "@/features/objectives/division-area";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { isUnavailableError } from "@/shared/detail/detail-nav";
import { detailHeadingClass } from "@/shared/detail/detail-page";
import { DetailUnavailable } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";

const routeApi = getRouteApi("/_app/division/");

export function DivisionPage() {
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const area = useDivisionArea();
  if (area.to === "/org" && !search.division) return <Navigate to="/org" replace />;
  if (access.ownDivisionIds === null && !search.division) return <DivisionList />;
  return <DivisionObjectivesPage />;
}

export function DivisionPageProblem({
  choice,
  division,
  switcher,
}: {
  choice: DivisionChoice;
  division: { error: unknown; refetch: () => unknown };
  switcher?: ReactNode;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const divisionArea = useDivisionArea();
  const areaName = i18n._(useDivisionAreaLabel());
  if (choice.status !== "error" && choice.status !== "none" && isUnavailableError(division.error)) {
    return (
      <DetailUnavailable
        title={t`Division not available`}
        list={{
          label: t`Go to ${areaName}`,
          link: divisionArea.to === "/org" ? { to: "/org" } : { to: "/division" },
        }}
      />
    );
  }
  const lookupFailed = Boolean(choice.lookupError);
  return (
    <div className="grid gap-6 md:gap-8">
      <header className="grid min-w-0 grid-cols-1 gap-2">
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className={detailHeadingClass}>
          {areaName}
        </h1>
        {lookupFailed || !switcher ? null : <div className="pt-1">{switcher}</div>}
      </header>
      {choice.status === "error" ? (
        <ErrorState
          error={choice.lookupError}
          onRetry={choice.retryLookup}
          title={t`Divisions couldn’t be loaded`}
        />
      ) : choice.status === "none" ? (
        <EmptyState
          kind="no-data"
          title={t`No active division`}
          description={t`Ask an admin to add you to a division`}
        />
      ) : (
        <ErrorState
          error={division.error}
          title={t`Division couldn’t be loaded`}
          onRetry={() => {
            void division.refetch();
            if (lookupFailed) choice.retryLookup();
          }}
        />
      )}
    </div>
  );
}

function DivisionObjectivesPage() {
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const year = search.year ?? currentYear();
  const choice = useDivisionChoice(search.division);
  const divisionId = choice.divisionId;
  const division = useDivisionDetail(divisionId);
  const mayManage = usePermissions()?.manage_objectives === true;

  const switcher = <DivisionSwitcher choice={choice} from="/division/" />;
  if (choice.status === "error" || choice.status === "none" || division.isError)
    return <DivisionPageProblem choice={choice} division={division} switcher={switcher} />;

  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section="objectives"
      year={search.year}
      switcher={switcher}
    >
      {divisionId ? (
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
      ) : null}
    </DivisionFrame>
  );
}
