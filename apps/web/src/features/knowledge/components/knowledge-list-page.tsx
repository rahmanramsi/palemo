import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { FileTextIcon } from "lucide-react";
import { useState } from "react";

import { isForbiddenError } from "@/api/client";
import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import { Forbidden } from "@/app/access-pages";
import { useActiveDivisionId } from "@/app/active-division";
import { useKnowledgeAccess } from "@/features/knowledge/access";
import {
  OpenCommentsMark,
  SharedCountMark,
  UpdatedAt,
} from "@/features/knowledge/components/knowledge-cells";
import {
  KnowledgeFilterChips,
  knowledgeFilterKeys,
  KnowledgeSearchAndFilter,
} from "@/features/knowledge/components/knowledge-filters";
import { KnowledgeReader } from "@/features/knowledge/components/knowledge-reader";
import { NewDocumentButton } from "@/features/knowledge/components/new-document-button";
import { useKnowledgeSelection } from "@/features/knowledge/components/use-knowledge-selection";
import { knowledgeKindLabels } from "@/features/knowledge/labels";
import { knowledgeSections } from "@/features/knowledge/list-model";
import {
  knowledgeListRoute,
  prefetchKnowledgeItem,
  useKnowledgeList,
  useRecentKnowledge,
} from "@/features/knowledge/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageFrame } from "@/shared/components/page-frame";
import { flattenPages } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { ListReader } from "@/shared/list-reader/list-reader";
import { ListRow, RowIcon } from "@/shared/list-reader/list-row";
import type { ListReaderGroup } from "@/shared/list-reader/types";
import { useIsMobile } from "@/shared/overlays/use-media-query";

function KnowledgeRow({ item, divisionId }: { item: KnowledgeItem; divisionId: string | null }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const kind = i18n._(knowledgeKindLabels[item.kind]);
  const source = item.division_id === divisionId ? item.author.name : item.division_name;
  return (
    <ListRow
      lead={<RowIcon icon={FileTextIcon} />}
      title={<span dir="auto">{item.title}</span>}
      time={<UpdatedAt value={item.updated_at} />}
      tag={item.status === "draft" ? t`Draft` : undefined}
      snippet={
        <>
          {kind} · <bdi>{source}</bdi>
        </>
      }
      state={
        item.open_comment_count > 0 || item.shares_count > 0 ? (
          <span className="inline-block space-x-2.5">
            <SharedCountMark count={item.shares_count} />
            <OpenCommentsMark count={item.open_comment_count} />
          </span>
        ) : undefined
      }
    />
  );
}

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

function useSettled<T>(value: T, changing: boolean): T {
  const [settled, setSettled] = useState(value);
  if (!changing && settled !== value) setSettled(value);
  return changing ? settled : value;
}

function useKnowledgeGroups(chosen: boolean) {
  const { t } = useLingui();
  const search = knowledgeListRoute.useSearch();
  const { query, noDivision } = useKnowledgeList();
  const recentQuery = useRecentKnowledge();
  const recents = recentQuery.data?.items ?? [];
  const recentOrder = useSettled(
    recents.map((item) => item.id).join(),
    chosen && recentQuery.isSuccess,
  );
  const narrowed = useSettled(
    knowledgeFilterKeys.some((key) => search[key] !== undefined),
    query.isPlaceholderData,
  );
  const documents = flattenPages(query.data);
  const paging = query.hasNextPage
    ? {
        hasNextPage: true,
        isFetchingNextPage: query.isFetchingNextPage,
        isFetchNextPageError: query.isFetchNextPageError,
        fetchNextPage: query.fetchNextPage,
      }
    : undefined;
  const failed = query.isError && !query.data;
  const { recent, others } =
    narrowed || failed
      ? { recent: [], others: documents }
      : knowledgeSections(recents, documents, recentOrder.split(","));

  const groups: ListReaderGroup<KnowledgeItem>[] = [];
  if (recent.length > 0)
    groups.push({
      id: "recent",
      label: t`Recently opened`,
      count: recent.length,
      items: recent,
    });
  if (others.length > 0 || paging)
    groups.push({
      id: "documents",
      items: others,
      ...(recent.length > 0
        ? { label: t`Other documents`, count: paging ? undefined : others.length }
        : {}),
      ...(paging ? { paging } : {}),
    });
  return {
    groups,
    noDivision,
    query: {
      isPending: (query.isPending && !noDivision) || (!narrowed && recentQuery.isPending),
      error: query.error,
      refetch: query.refetch,
      isPlaceholderData: query.isPlaceholderData,
    },
  };
}

export function KnowledgeListPage() {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const access = useKnowledgeAccess();
  const divisionId = useActiveDivisionId() ?? null;
  const phone = useIsMobile();
  const search = knowledgeListRoute.useSearch();
  const { selected, chosen } = useKnowledgeSelection();
  const { groups, noDivision, query } = useKnowledgeGroups(chosen);
  useRememberListSearch(knowledgeFilterKeys);

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const tools = (
    <KnowledgeSearchAndFilter
      showDrafts={access.canWrite}
      {...(phone ? {} : { className: "w-84" })}
    />
  );
  const hasChips = knowledgeFilterKeys.some((key) => key !== "q" && search[key] !== undefined);
  const chips = hasChips ? <KnowledgeFilterChips /> : null;
  const newDocument = access.canWrite ? (
    <NewDocumentButton placement={phone ? "floating" : "bar"} />
  ) : null;

  return (
    <PageFrame
      title={t`Knowledge`}
      body="fill"
      controls={phone ? null : tools}
      actions={phone ? null : newDocument}
    >
      <ListReader<KnowledgeItem>
        name="knowledge"
        scrollKey={knowledgeFilterKeys.map((key) => search[key] ?? "").join("|")}
        listLabel={t`Knowledge`}
        readerLabel={t`Document`}
        groups={groups}
        getKey={(item) => item.id}
        linkTo={(item) =>
          phone
            ? { to: "/knowledge/$id", params: { id: item.id } }
            : { to: "/knowledge", search: { ...search, doc: item.id } }
        }
        renderRow={(item) => <KnowledgeRow item={item} divisionId={divisionId} />}
        selectedKey={selected}
        closeTo={{ to: "/knowledge", search: { ...search, doc: undefined } }}
        query={query}
        empty={<KnowledgeEmpty noDivision={noDivision} />}
        errorTitle={t`Knowledge couldn’t be loaded`}
        tools={
          phone ? (
            <div className="grid gap-2 pt-2">
              {tools}
              {chips}
            </div>
          ) : chips ? (
            <div className="pt-2">{chips}</div>
          ) : null
        }
        phoneAction={newDocument}
        autoSelectFirst
        onPrefetch={(id) => prefetchKnowledgeItem(queryClient, id)}
      >
        {selected ? (
          <KnowledgeReader
            id={selected}
            listed={groups.flatMap((group) => group.items).find((item) => item.id === selected)}
          />
        ) : null}
      </ListReader>
    </PageFrame>
  );
}
