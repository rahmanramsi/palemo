// Teams of a division: list (cursor via URL), "Create team" (`?new=team`) and the team sheet
// (`?team=<id>`: rename + members). Both overlays are lazy chunks.
import { Plural, useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";
import { PlusIcon, UsersIcon } from "lucide-react";
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Team } from "@/api/generated/model/team";
import { Button } from "@/components/ui/button";
import { useDivisionTeams } from "@/features/org/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const CreateTeamDialog = lazyWithRetry(
  () => import("@/features/org/components/create-team-dialog"),
);
const TeamSheet = lazyWithRetry(() => import("@/features/org/components/team-sheet"));

const routeApi = getRouteApi("/_app/org/divisions/$divisionId/");

function MemberCount({ count }: { count: number }) {
  return (
    <span className="font-numeric tabular-nums">
      <Plural value={count} one="# member" other="# members" />
    </span>
  );
}

export function TeamsSection({
  divisionId,
  canManage,
}: {
  divisionId: string;
  canManage: boolean;
}) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const query = useDivisionTeams(divisionId, search);
  const list = useListSearch();

  const createOverlay = useOverlayParam("new");
  const createOpen = canManage && createOverlay.value === "team";
  const createMounted = useMountAfterFirstOpen(createOpen);

  const teamOverlay = useOverlayParam("team");
  const teamId = teamOverlay.value;
  const sheetMounted = useMountAfterFirstOpen(teamId !== undefined);

  const addButton = canManage ? (
    <Button type="button" variant="outline" onClick={() => createOverlay.open("team")}>
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create team`}
    </Button>
  ) : null;

  const teamButton = (team: Team) => (
    <button
      type="button"
      onClick={() => teamOverlay.open(team.id)}
      className="min-w-0 text-left font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
    >
      {team.name}
    </button>
  );

  return (
    <section aria-labelledby="division-teams-heading" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="division-teams-heading" className="font-heading text-lg font-semibold">
          {t`Teams`}
        </h2>
        {addButton}
      </div>
      <div role="search" aria-label={t`Search teams`} className="max-w-sm">
        <ListSearchBox q={search.q} placeholder={t`Team name`} />
      </div>
      <DataTable
        caption={t`Teams`}
        errorTitle={t`Teams couldn’t be loaded`}
        query={query}
        getRowKey={(team) => team.id}
        paginationLabel={t`Teams pages`}
        columns={[
          { id: "name", header: t`Team`, rowHeader: true, cell: teamButton },
          {
            id: "members",
            header: t`Members`,
            align: "end",
            skeletonWidth: "4rem",
            cell: (team) => <MemberCount count={team.member_count} />,
          },
        ]}
        renderCard={(team) => (
          <div className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4">
            {teamButton(team)}
            <span className="flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground">
              <UsersIcon aria-hidden="true" className="size-4" />
              <MemberCount count={team.member_count} />
            </span>
          </div>
        )}
        cardSkeletonClassName="h-16"
        empty={
          search.q ? (
            <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(["q"])} />
          ) : (
            <EmptyState kind="no-data" title={t`No teams yet`} action={addButton} />
          )
        }
      />
      {createMounted ? (
        <Suspense fallback={null}>
          <CreateTeamDialog
            open={createOpen}
            onClose={createOverlay.close}
            divisionId={divisionId}
          />
        </Suspense>
      ) : null}
      {sheetMounted ? (
        <Suspense fallback={null}>
          <TeamSheet teamId={teamId} onClose={teamOverlay.close} canManage={canManage} />
        </Suspense>
      ) : null}
    </section>
  );
}
