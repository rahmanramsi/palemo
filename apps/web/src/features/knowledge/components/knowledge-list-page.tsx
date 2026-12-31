import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";

import { isForbiddenError } from "@/api/client";
import { Forbidden } from "@/app/access-pages";
import { useKnowledgeAccess } from "@/features/knowledge/access";
import {
  KnowledgeFilterChips,
  knowledgeFilterKeys,
  KnowledgeSearchAndFilter,
} from "@/features/knowledge/components/knowledge-filters";
import { KnowledgePhoneList } from "@/features/knowledge/components/knowledge-phone-list";
import {
  KnowledgeTableFrame,
  KnowledgeTableRow,
  KnowledgeTableSkeleton,
} from "@/features/knowledge/components/knowledge-table";
import { NewDocumentButton } from "@/features/knowledge/components/new-document-button";
import { prefetchDocument } from "@/features/knowledge/document/prefetch";
import {
  knowledgeListRoute,
  useKnowledgeList,
  useRecentKnowledge,
} from "@/features/knowledge/queries";
import { RECENTS_SHOWN } from "@/features/knowledge/recents";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { ListRowSkeleton } from "@/shared/list-reader/list-row";
import { createPrefetchGate, prefetchLimits } from "@/shared/list-reader/prefetch-gate";
import { useListScroll } from "@/shared/list-reader/use-list-scroll";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const listParams = [...knowledgeFilterKeys, "sort"] as const;
const skeletonRows = 10;
const mayPrefetch = createPrefetchGate(prefetchLimits);

function KnowledgeEmpty({ noDivision }: { noDivision: boolean }) {
  const { t } = useLingui();
  const { canWrite } = useKnowledgeAccess();
  const list = useListSearch();
  const { q, kind, status, comments, source } = knowledgeListRoute.useSearch();
  const clear = () => list.clearFilters(knowledgeFilterKeys);
  if (noDivision) return <EmptyState kind="no-data" title={t`No division yet`} />;
  if (q)
    return <EmptyState kind="no-results" title={t`No results for “${q}”`} onClearFilters={clear} />;
  if (source === "shared") return <EmptyState kind="no-data" title={t`No shared documents yet`} />;
  if (kind || comments || (status && !canWrite))
    return <EmptyState kind="no-results" onClearFilters={clear} />;
  return (
    <EmptyState
      kind="no-data"
      title={status ? t`No drafts` : t`No knowledge yet`}
      action={canWrite ? <NewDocumentButton /> : undefined}
    />
  );
}

export function KnowledgeListPage() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const { canWrite } = useKnowledgeAccess();
  const phone = useIsMobile();
  const search = knowledgeListRoute.useSearch();
  const { query, noDivision } = useKnowledgeList();
  const scroller = useRef<HTMLDivElement>(null);
  const scope = listParams.map((key) => search[key] ?? "").join("|");
  useListScroll(scroller, `knowledge:${scope}`);
  useRememberListSearch(listParams);

  const grouped = phone && listParams.every((key) => search[key] === undefined);
  const recents = useRecentKnowledge(grouped);

  const wanted = search.source === "shared";
  const [shared, setShared] = useState(wanted);
  if (shared !== wanted && !query.isPlaceholderData) setShared(wanted);

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const onPrefetch = (id: string) => {
    if (mayPrefetch(id, performance.now())) prefetchDocument(queryClient, id);
  };
  const items = flattenPages(query.data);
  const waiting = (query.isPending || (grouped && recents.isPending)) && !noDivision;
  const tools = <KnowledgeSearchAndFilter showDrafts={canWrite} phone={phone} />;
  const hasChips = knowledgeFilterKeys.some((key) => key !== "q" && search[key] !== undefined);

  let list: ReactNode;
  if (waiting)
    list = (
      <>
        {phone ? (
          Array.from({ length: skeletonRows }, (_, index) => <ListRowSkeleton key={index} />)
        ) : (
          <KnowledgeTableFrame sort={search.sort} shared={shared}>
            <KnowledgeTableSkeleton rows={skeletonRows} />
          </KnowledgeTableFrame>
        )}
        <LoadingStatus />
      </>
    );
  else if (query.error && items.length === 0)
    list = (
      <ErrorState
        error={query.error}
        title={t`Knowledge couldn’t be loaded`}
        onRetry={() => void query.refetch()}
        className="max-md:mx-4"
      />
    );
  else if (items.length === 0)
    list = (
      <div className="max-md:px-4">
        <KnowledgeEmpty noDivision={noDivision} />
      </div>
    );
  else if (phone)
    list = (
      <KnowledgePhoneList
        recents={grouped ? (recents.data?.items.slice(0, RECENTS_SHOWN) ?? []) : []}
        items={items}
        complete={!query.hasNextPage}
        shared={shared}
        busy={query.isPlaceholderData}
        onPrefetch={onPrefetch}
      />
    );
  else
    list = (
      <KnowledgeTableFrame sort={search.sort} shared={shared} busy={query.isPlaceholderData}>
        {items.map((item) => (
          <KnowledgeTableRow key={item.id} item={item} shared={shared} onPrefetch={onPrefetch} />
        ))}
      </KnowledgeTableFrame>
    );

  return (
    <PageFrame
      title={t`Knowledge`}
      body="fill"
      controls={phone ? null : tools}
      actions={phone || !canWrite ? null : <NewDocumentButton placement="bar" />}
    >
      {phone ? <div className="shrink-0 px-4 py-2">{tools}</div> : null}
      {hasChips ? (
        <div className="shrink-0 px-4 pt-1 pb-2 md:pt-2">
          <KnowledgeFilterChips />
        </div>
      ) : null}
      <div
        ref={scroller}
        data-list-scroll=""
        className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain md:px-4"
      >
        <div className="pb-6 max-md:pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] [&_[data-slot=table-container]]:overflow-x-visible">
          {list}
          <LoadMoreButton
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={query.fetchNextPage}
          >
            {query.isFetchNextPageError ? t`Try again` : t`Load more`}
          </LoadMoreButton>
        </div>
      </div>
      {phone && canWrite ? (
        <div className="absolute end-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <NewDocumentButton placement="floating" />
        </div>
      ) : null}
    </PageFrame>
  );
}
