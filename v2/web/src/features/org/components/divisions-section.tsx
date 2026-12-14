import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Suspense } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { Division } from "@/api/generated/model/division";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import type { ListQueryState } from "@/shared/data-table/types";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const CreateDivisionDialog = lazyWithRetry(
  () => import("@/features/org/components/create-division-dialog"),
);

/** Names of the supervisors, or a muted "No supervisor" (never an empty cell). */
export function SupervisorNames({ people }: { people: readonly UserSummary[] }) {
  const { t } = useLingui();
  if (people.length === 0) return <span className="text-muted-foreground">{t`No supervisor`}</span>;
  return (
    <span className="line-clamp-2 [overflow-wrap:anywhere]">
      {people.map((p) => p.name).join(", ")}
    </span>
  );
}

/** Opens the division's first sibling page, Objectives (F-r4-020); Members and Teams are linked there. */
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

/**
 * "Rename …" (F-r4-039: the only edit here is the name): opens the rename dialog on the division's
 * page. Display only (fail closed): `Division.permissions`, as the dialog itself; the API decides.
 */
function RenameDivisionLink({ division, label }: { division: Division; label: string }) {
  if (
    division.permissions.can_edit !== true ||
    division.permissions.can_manage_supervisors !== true
  )
    return null;
  return (
    <Link
      to="/division"
      search={{ division: division.id, rename: "division" }}
      aria-label={label}
      className={buttonVariants({ variant: "ghost", size: "icon" })}
    >
      <PencilIcon aria-hidden="true" />
    </Link>
  );
}

/** Divisions list (cards below md, table from md) and its "Create division" dialog. */
/** "Create division" (`?new=division`): the page's primary action, in the PageHeader action slot. */
/** `secondary`: inside an empty state, while the header keeps the view's one primary (W-31). */
export function AddDivisionButton({ secondary = false }: { secondary?: boolean }) {
  const { t } = useLingui();
  const overlay = useOverlayParam("new");
  return (
    <Button
      type="button"
      variant={secondary ? "outline" : "default"}
      className="pointer-coarse:h-11"
      onClick={() => overlay.open("division")}
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create division`}
    </Button>
  );
}

export function DivisionsSection({
  query,
  q,
  canManage,
}: {
  query: ListQueryState<Division>;
  /** Current `?q=` (division name search). */
  q: string | undefined;
  canManage: boolean;
}) {
  const { t } = useLingui();
  const list = useListSearch();
  const overlay = useOverlayParam("new");
  const open = overlay.value === "division";
  const mounted = useMountAfterFirstOpen(open);
  const addButton = canManage ? <AddDivisionButton secondary /> : null;

  return (
    // The page h1 ("Organization") and the active section link already name this list: no
    // second visible heading; the table caption stays for screen readers (W-4).
    <div className="grid gap-4">
      <div role="search" aria-label={t`Search divisions`} className="w-full max-w-sm">
        <ListSearchBox q={q} placeholder={t`Division name`} />
      </div>
      <DataTable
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
            // Bound the name column so a long name wraps instead of pushing the other columns away.
            cell: (d) => (
              <div className="max-w-96 min-w-40">
                <DivisionLink division={d} />
              </div>
            ),
          },
          {
            id: "supervisors",
            header: t`Supervisors`,
            cell: (d) => <SupervisorNames people={d.supervisors} />,
            skeletonWidth: "50%",
          },
          {
            id: "team_count",
            header: t`Teams`,
            align: "end",
            skeletonWidth: "2rem",
            cell: (d) => d.team_count,
          },
          {
            id: "actions",
            header: t`Actions`,
            headerHidden: true,
            align: "end",
            className: "w-14",
            cell: (d) => {
              const name = d.name;
              return <RenameDivisionLink division={d} label={t`Rename ${name}`} />;
            },
          },
        ]}
        renderCard={(d) => {
          const name = d.name;
          return (
            <div className="flex items-start justify-between gap-3 rounded-xl border bg-card p-4">
              <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1">
                <DivisionLink division={d} />
                <p className="text-sm">
                  <SupervisorNames people={d.supervisors} />
                </p>
                <p className="font-numeric text-sm text-muted-foreground tabular-nums">
                  <Plural value={d.team_count} one="# team" other="# teams" />
                </p>
              </div>
              <RenameDivisionLink division={d} label={t`Rename ${name}`} />
            </div>
          );
        }}
        cardSkeletonClassName="h-26"
        // Appearance follows this list: reserve a typical tenant's few divisions, not a full page.
        skeletonRows={3}
        empty={
          q ? (
            <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(["q"])} />
          ) : (
            <EmptyState kind="no-data" title={t`No divisions yet`} action={addButton} />
          )
        }
      />
      {mounted ? (
        <Suspense fallback={null}>
          <CreateDivisionDialog open={open} onClose={overlay.close} />
        </Suspense>
      ) : null}
    </div>
  );
}
