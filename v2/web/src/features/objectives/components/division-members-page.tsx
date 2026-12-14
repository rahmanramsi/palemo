// Division › Members (J-V5 context; IA-36 sibling of /division): the people of the division
// (GET /people?division_id=, cursor pagination) with their teams and role, inside the division frame.
// Members and reviewers of work are chosen on each objective and project page (IA-7), so this page
// only lists people; it is not a main-nav area of its own (IA-3).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi, Navigate } from "@tanstack/react-router";

import { isForbiddenError } from "@/api/client";
import { useListPeople } from "@/api/generated/endpoints/users/users";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { roleLabels } from "@/app/navigation";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import {
  DivisionSwitcher,
  useDivisionChoice,
} from "@/features/objectives/components/division-switchers";
import { useDivisionArea } from "@/features/objectives/division-area";
import { useDivisionDetail } from "@/features/objectives/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { DataTable } from "@/shared/data-table/data-table";

const routeApi = getRouteApi("/_app/division/members");

function PeopleTable({ divisionId }: { divisionId: string }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const search = routeApi.useSearch();
  const query = useListPeople(
    {
      limit: search.limit,
      division_id: divisionId,
      ...(search.cursor ? { cursor: search.cursor } : {}),
    },
    { query: { placeholderData: keepPreviousData } },
  );
  // `role` is optional on UserSummary: unknown roles show a neutral dash.
  const role = (p: UserSummary) =>
    p.role ? i18n._(roleLabels[p.role]) : <span className="text-muted-foreground">–</span>;
  // `teams`: the person's teams in this division (GET /people?division_id=); absent = none
  // (supervisors who are in no team of the division).
  const teams = (p: UserSummary) =>
    p.teams && p.teams.length > 0 ? (
      <span className="[overflow-wrap:anywhere]">
        {p.teams.map((team) => team.name).join(", ")}
      </span>
    ) : (
      <span className="text-muted-foreground">{t`None`}</span>
    );
  if (isForbiddenError(query.error))
    return (
      <ErrorState
        title={t`Members couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  return (
    <DataTable<UserSummary>
      caption={t`Members`}
      errorTitle={t`Members couldn’t be loaded`}
      query={query}
      getRowKey={(p) => p.id}
      paginationLabel={t`Member pages`}
      columns={[
        {
          id: "name",
          header: t`Name`,
          rowHeader: true,
          cell: (p) => <span className="[overflow-wrap:anywhere]">{p.name}</span>,
        },
        { id: "teams", header: t`Teams`, cell: teams },
        { id: "role", header: t`Role`, width: "10rem", skeletonWidth: "5rem", cell: role },
      ]}
      renderCard={(p) => (
        <div className="grid gap-1 rounded-xl border bg-card p-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
            <span className="shrink-0 text-sm text-muted-foreground">{role(p)}</span>
          </div>
          <span className="text-sm text-muted-foreground">{teams(p)}</span>
        </div>
      )}
      cardSkeletonClassName="h-[4.5rem]"
      empty={<EmptyState kind="no-data" title={t`No members yet`} />}
    />
  );
}

export function DivisionMembersPage() {
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const choice = useDivisionChoice(search.division);
  const divisionId = choice.divisionId;
  const division = useDivisionDetail(divisionId);
  const divisionArea = useDivisionArea();

  // Admins open a division from Organization (PLAN §4), never an arbitrary first one (F-r3-008).
  if (divisionArea.to === "/org" && !search.division) return <Navigate to="/org" replace />;
  // Roles that see every division pick one from the Divisions list, like DivisionPage.
  if (access.ownDivisionIds === null && !search.division)
    return <Navigate to="/division" replace />;

  const switcher = <DivisionSwitcher choice={choice} from="/division/members" />;
  if (choice.status === "error" || choice.status === "none" || division.isError)
    return <DivisionPageProblem choice={choice} division={division} switcher={switcher} />;

  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section="members"
      year={search.year}
      switcher={switcher}
    >
      {divisionId ? <PeopleTable key={divisionId} divisionId={divisionId} /> : null}
    </DivisionFrame>
  );
}
