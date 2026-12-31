import { Plural, useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { PlusIcon, UsersIcon } from "lucide-react";
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Team } from "@/api/generated/model/team";
import { Button } from "@/components/ui/button";
import { useDivisionTeams } from "@/features/org/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { ListToolbar } from "@/shared/data-table/list-toolbar";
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
  reserveActions = false,
}: {
  divisionId: string;
  canManage: boolean;
  reserveActions?: boolean;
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
    <Link
      from="/org/divisions/$divisionId/"
      to="."
      search={(prev) => ({ ...prev, team: team.id })}
      state={(prev) => ({ ...prev, palemoOverlay: "team" })}
      resetScroll={false}
      className="min-w-0 text-left font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
    >
      {team.name}
    </Link>
  );

  return (
    <section
      aria-labelledby="division-teams-heading"
      className="grid grid-cols-[minmax(0,1fr)] gap-3"
    >
      <h2 id="division-teams-heading" className="sr-only">
        {t`Teams`}
      </h2>
      <ListToolbar
        label={t`Search teams`}
        search={<ListSearchBox q={search.q} placeholder={t`Team name`} />}
        trailing={
          addButton ??
          (reserveActions ? (
            <SkeletonBlock className="h-9 w-32 rounded-lg pointer-coarse:h-11" />
          ) : null)
        }
      />
      <DataTable
        caption={t`Teams`}
        narrow="rows"
        errorTitle={t`Teams couldn’t be loaded`}
        query={query}
        getRowKey={(team) => team.id}
        paginationLabel={t`Teams pages`}
        columns={[
          { id: "name", header: t`Team`, rowHeader: true, cell: teamButton },
          {
            id: "members",
            header: t`Members`,
            width: "8rem",
            grow: 50,
            skeletonWidth: "2rem",
            cell: (team) => <span className="font-numeric tabular-nums">{team.member_count}</span>,
          },
        ]}
        renderCard={(team) => (
          <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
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
