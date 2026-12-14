// Route `/knowledge` (journeys J-S6, J-V2): readable items, newest update first; full-text `q`,
// kind and division filters in the URL; cursor pages; cards below md.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";

import { isForbiddenError } from "@/api/client";
import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import { Forbidden } from "@/app/access-pages";
import { buttonVariants } from "@/components/ui/button";
import { useKnowledgeAccess } from "@/features/knowledge/access";
import {
  KindBadge,
  SharedCount,
  KnowledgeLink,
  UpdatedAt,
} from "@/features/knowledge/components/knowledge-cells";
import {
  knowledgeFilterKeys,
  KnowledgeFilters,
} from "@/features/knowledge/components/knowledge-filters";
import { useKnowledgeList } from "@/features/knowledge/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";

const title = msg`Knowledge`;

export function KnowledgeListPage() {
  const { t } = useLingui();
  const access = useKnowledgeAccess();
  const list = useListSearch();
  useRememberListSearch();
  const { search, query } = useKnowledgeList();
  // Rows are keyed per result set, not only per id: when a filter or page swaps the list, an item
  // present in both results must not keep its DOM node and jump to a new position (CLS 0.16–0.36
  // on phone when changing the kind filter). New nodes appearing in place are not a layout shift.
  // While the previous result is shown dimmed (placeholder), keep a separate generation so the
  // arriving result never reuses those nodes either. Focus is on the filter or pager, not in a row.
  const rowGeneration = query.isPlaceholderData
    ? "previous"
    : [search.q, search.kind, search.division_id, search.cursor, search.limit].join("|");

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const writeButton = (
    <Link to="/knowledge/new" className={buttonVariants({ className: "pointer-coarse:h-11" })}>
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create knowledge`}
    </Link>
  );
  const q = search.q;
  const empty = q ? (
    <EmptyState
      kind="no-results"
      title={t`No results for “${q}”`}
      onClearFilters={() => list.clearFilters(knowledgeFilterKeys)}
    />
  ) : search.kind || search.division_id ? (
    <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(knowledgeFilterKeys)} />
  ) : (
    <EmptyState
      kind="no-data"
      title={t`No knowledge yet`}
      action={access.canWrite ? writeButton : undefined}
    />
  );

  return (
    <>
      <PageHeader title={title} actions={access.canWrite ? writeButton : undefined} />

      <div className="grid gap-4">
        <KnowledgeFilters />
        <DataTable<KnowledgeItem>
          caption={t`Knowledge`}
          errorTitle={t`Knowledge couldn’t be loaded`}
          query={query}
          getRowKey={(k) => `${rowGeneration}:${k.id}`}
          paginationLabel={t`Knowledge pages`}
          // Fixed widths (xl+, where the title keeps room) for the short columns, so a filter that
          // changes the rows does not re-flow the auto-layout table and move the headers (desktop
          // CLS); the title takes the rest.
          columns={[
            {
              id: "title",
              header: t`Title`,
              rowHeader: true,
              className: "min-w-48 md:min-w-64 max-w-96",
              cell: (k) => <KnowledgeLink item={k} />,
            },
            {
              id: "kind",
              header: t`Kind`,
              className: "xl:w-28",
              skeletonWidth: "4rem",
              cell: (k) => <KindBadge kind={k.kind} />,
            },
            {
              id: "division",
              header: t`Division`,
              // Wraps instead of truncating: the full name is never hover-only (UX §6.5).
              className: "max-w-48 wrap-anywhere xl:w-48",
              skeletonWidth: "6rem",
              cell: (k) => <span dir="auto">{k.division_name}</span>,
            },
            {
              id: "author",
              header: t`Created by`,
              className: "max-w-48 wrap-anywhere xl:w-48",
              skeletonWidth: "6rem",
              cell: (k) => <span dir="auto">{k.author.name}</span>,
            },
            {
              id: "shared",
              header: t`Sharing`,
              className: "xl:w-48",
              skeletonWidth: "6rem",
              cell: (k) => <SharedCount count={k.shares_count} />,
            },
            {
              id: "updated",
              header: t`Updated`,
              className: "xl:w-40",
              skeletonWidth: "5rem",
              cell: (k) => <UpdatedAt value={k.updated_at} />,
            },
          ]}
          renderCard={(k) => (
            <div className="relative grid gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <KnowledgeLink item={k} stretched />
                </div>
                <KindBadge kind={k.kind} />
              </div>
              <p className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
                <span className="min-w-0 truncate">
                  {k.division_name} · {k.author.name}
                </span>
                <SharedCount count={k.shares_count} />
                {/* Above the stretched card link, so the exact time stays reachable. */}
                <UpdatedAt value={k.updated_at} className="relative z-10" />
              </p>
            </div>
          )}
          cardSkeletonClassName="h-[5.5rem]"
          empty={empty}
        />
      </div>
    </>
  );
}
