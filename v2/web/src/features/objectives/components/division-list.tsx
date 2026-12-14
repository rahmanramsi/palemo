// Divisions (managers, every division; W-15, IA-35): /division without `?division=`. One list with
// search, cursor paging and summary columns; a row opens the division's objectives.
import { msg } from "@lingui/core/macro";
import { Plural, useLingui } from "@lingui/react/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";

import { useListDivisions } from "@/api/generated/endpoints/organization/organization";
import type { Division } from "@/api/generated/model/division";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";

const title = msg`Divisions`;
const routeApi = getRouteApi("/_app/division/");
// The list's own params: the division's Objectives page shares /division (`division`, `year`).
const LIST_PARAMS = ["q", "cursor", "limit"] as const;

function DivisionLink({ division }: { division: Division }) {
  return (
    <Link
      to="/division"
      search={{ division: division.id }}
      className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
    >
      {division.name}
    </Link>
  );
}

function Supervisors({ division }: { division: Division }) {
  const { t } = useLingui();
  if (division.supervisors.length === 0)
    return <span className="text-muted-foreground">{t`No supervisor`}</span>;
  return (
    <span className="line-clamp-2 [overflow-wrap:anywhere]">
      {division.supervisors.map((p) => p.name).join(", ")}
    </span>
  );
}

export function DivisionList() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const list = useListSearch();
  useRememberListSearch(LIST_PARAMS);
  const query = useListDivisions(
    {
      limit: search.limit,
      ...(search.cursor ? { cursor: search.cursor } : {}),
      ...(search.q ? { q: search.q } : {}),
    },
    { query: { placeholderData: keepPreviousData } },
  );
  return (
    <>
      <PageHeader title={title} />
      <div className="grid gap-4">
        <div role="search" aria-label={t`Search divisions`} className="max-w-sm">
          <ListSearchBox q={search.q} placeholder={t`Division name`} />
        </div>
        <DataTable<Division>
          caption={t`Divisions`}
          errorTitle={t`Divisions couldn’t be loaded`}
          query={query}
          getRowKey={(d) => d.id}
          paginationLabel={t`Divisions pages`}
          columns={[
            {
              id: "name",
              header: t`Name`,
              rowHeader: true,
              cell: (d) => (
                <div className="max-w-96 min-w-40">
                  <DivisionLink division={d} />
                </div>
              ),
            },
            {
              id: "supervisors",
              header: t`Supervisors`,
              skeletonWidth: "50%",
              cell: (d) => <Supervisors division={d} />,
            },
            {
              id: "team_count",
              header: t`Teams`,
              align: "end",
              skeletonWidth: "2rem",
              cell: (d) => d.team_count,
            },
          ]}
          renderCard={(d) => (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1 rounded-xl border bg-card p-4">
              <DivisionLink division={d} />
              <p className="text-sm">
                <Supervisors division={d} />
              </p>
              <p className="font-numeric text-sm text-muted-foreground tabular-nums">
                <Plural value={d.team_count} one="# team" other="# teams" />
              </p>
            </div>
          )}
          cardSkeletonClassName="h-26"
          empty={
            search.q ? (
              <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(["q"])} />
            ) : (
              <EmptyState kind="no-data" title={t`No divisions yet`} />
            )
          }
        />
      </div>
    </>
  );
}
