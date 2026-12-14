// Division › Objectives (J-V0, J-V0b, UX §7.5): the division frame (DivisionFrame on DetailPage:
// header, facts, sibling links, vision and mission), then the objectives of the selected year and
// the division's activity (UX §18).
// Division (`?division=`) and year (`?year=`, a filter of the objectives list) live in the URL.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Navigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { RecordActivitySlot } from "@/features/audit/record-activity-slot";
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
  // Admins reach divisions through Organization (PLAN §4): no second division list (F-r3-008).
  if (area.to === "/org" && !search.division) return <Navigate to="/org" replace />;
  if (access.ownDivisionIds === null && !search.division) return <DivisionList />;
  return <DivisionObjectivesPage />;
}

/**
 * No division to show (lookup failed, not in a division) or the division failed to load: the area
 * heading and the state. Shared by the Objectives and Members pages.
 */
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
  // 404 and 403 (and a malformed id) look the same as for every other record (D-26, F-r4-005).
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
  // One failure, one error panel (W-26, F-r6-035): when the division names failed too, the
  // switcher (which would add its own error and show its label as the value) is left out and the
  // one "Try again" reloads both.
  const lookupFailed = Boolean(choice.lookupError);
  return (
    <div className="grid gap-6 md:gap-8">
      {/* The title's context selector sits under it, in DetailPage's `context` slot, so it keeps
          its place between loading, loaded and failed states (F-r7-046). */}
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
        // /me leaves archived divisions out (contract): "no active division" is true both for
        // users without a division and for those whose divisions are all archived (ARCH-2).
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
  // Reserve "Create objective" while the division loads only for roles that may manage objectives:
  // staff never get the button, so their skeleton has no placeholder there (F-r3-044).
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
        <>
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
          {/* The division's history (vision, missions, supervisors, teams) on its first page,
              loaded when scrolled near (D-14). */}
          {division.data ? (
            <RecordActivitySlot type="division" id={divisionId} version={division.data.version} />
          ) : null}
        </>
      ) : null}
    </DivisionFrame>
  );
}
