import { msg } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, FileTextIcon, FileUpIcon, PlusIcon } from "lucide-react";
import { useRef } from "react";

import { isForbiddenError } from "@/api/client";
import type { KnowledgeItem } from "@/api/generated/model/knowledgeItem";
import { Forbidden } from "@/app/access-pages";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useKnowledgeAccess } from "@/features/knowledge/access";
import { OpenCommentsBadge } from "@/features/knowledge/components/open-comments-badge";
import {
  DraftBadge,
  KindBadge,
  SharedCount,
  KnowledgeLink,
  UpdatedAt,
} from "@/features/knowledge/components/knowledge-cells";
import { documentTemplates, templateLabels } from "@/features/knowledge/editor/templates";
import { useNewDocument } from "@/features/knowledge/editor/use-new-document";
import { WORD_EXTENSIONS } from "@/features/knowledge/editor/word-file";
import {
  knowledgeFilterKeys,
  KnowledgeFilters,
} from "@/features/knowledge/components/knowledge-filters";
import { useKnowledgeList, useRecentKnowledge } from "@/features/knowledge/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";

const title = msg`Knowledge`;

function NewDocumentButton() {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { start, importWord, cancelImport, pending } = useNewDocument();
  const trigger = useRef<HTMLButtonElement>(null);
  const wordFile = useRef<HTMLInputElement>(null);
  const importing = pending === "word";
  return (
    <>
      {importing ? (
        <Button
          type="button"
          variant="outline"
          className="pointer-coarse:h-11"
          onClick={() => {
            trigger.current?.focus();
            cancelImport();
          }}
        >
          {t`Cancel`}
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          ref={trigger}
          render={
            <Button className="pointer-coarse:h-11" aria-disabled={pending !== null || undefined} />
          }
        >
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          {importing ? t`Importing…` : pending ? t`Creating…` : t`New document`}
          <ChevronDownIcon aria-hidden="true" data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {documentTemplates.map((template) => (
            <DropdownMenuItem key={template} onClick={() => void start(template)}>
              <FileTextIcon aria-hidden="true" />
              {i18n._(templateLabels[template])}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => wordFile.current?.click()}>
            <FileUpIcon aria-hidden="true" />
            {t`Import Word file`}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={wordFile}
        type="file"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        accept={WORD_EXTENSIONS.join(",")}
        data-slot="word-file"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void importWord(file);
        }}
      />
      {importing ? <LoadingStatus label={t`Importing…`} /> : null}
    </>
  );
}

const recentCardClass = "h-[5.75rem] w-[min(16rem,75vw)] shrink-0 snap-start rounded-xl";

function RecentDocuments() {
  const { t } = useLingui();
  const query = useRecentKnowledge();
  const items = query.data?.items ?? [];
  if (query.isSuccess && items.length === 0) return null;
  return (
    <section
      aria-labelledby="knowledge-recent-heading"
      className="grid min-w-0 gap-2"
      data-slot="knowledge-recent"
    >
      <h2 id="knowledge-recent-heading" className="font-heading text-base font-semibold">
        {t`Recently opened`}
      </h2>
      <div className="h-[6.5rem] min-w-0">
        {query.isPending ? (
          <ul className="flex h-full gap-2 overflow-hidden" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i}>
                <Skeleton className={recentCardClass} />
              </li>
            ))}
          </ul>
        ) : query.isError ? null : (
          <ul className="flex h-full snap-x gap-2 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin]">
            {items.map((k) => (
              <li
                key={k.id}
                className={`${recentCardClass} relative grid min-w-0 grid-cols-1 content-between gap-1 overflow-hidden border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring`}
              >
                <KnowledgeLink item={k} stretched />
                {k.status === "draft" ? (
                  <span className="flex min-w-0 items-center">
                    <DraftBadge />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function KnowledgeListPage() {
  const { t } = useLingui();
  const access = useKnowledgeAccess();
  const list = useListSearch();
  useRememberListSearch();
  const { search, query, noDivision } = useKnowledgeList();
  const rowKeyResultSet = query.isPlaceholderData
    ? "previous"
    : [
        search.source,
        search.q,
        search.kind,
        search.status,
        search.comments,
        search.cursor,
        search.limit,
      ].join("|");
  const drafts = search.status === "draft";
  const showDivision = search.source === "shared";

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const writeButton = <NewDocumentButton />;
  const q = search.q;
  const empty = q ? (
    <EmptyState
      kind="no-results"
      title={t`No results for “${q}”`}
      onClearFilters={() => list.clearFilters(knowledgeFilterKeys)}
    />
  ) : search.source === "shared" ? (
    <EmptyState kind="no-data" title={t`Nothing shared with you`} />
  ) : search.kind || search.comments || (drafts && !access.canWrite) ? (
    <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(knowledgeFilterKeys)} />
  ) : drafts ? (
    <EmptyState
      kind="no-data"
      title={t`No drafts`}
      action={access.canWrite ? writeButton : undefined}
    />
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
        <RecentDocuments />
        <KnowledgeFilters showDrafts={access.canWrite} />
        {noDivision ? (
          <EmptyState kind="no-data" title={t`No division yet`} />
        ) : (
          <DataTable<KnowledgeItem>
            caption={t`Knowledge`}
            errorTitle={t`Knowledge couldn’t be loaded`}
            query={query}
            getRowKey={(k) => `${rowKeyResultSet}:${k.id}`}
            paginationLabel={t`Knowledge pages`}
            columns={[
              {
                id: "title",
                header: t`Title`,
                rowHeader: true,
                className: "min-w-48 md:min-w-64 max-w-96",
                cell: (k) => (
                  <span className="flex min-w-0 items-start gap-2">
                    <KnowledgeLink item={k} />
                    {k.status === "draft" ? <DraftBadge /> : null}
                    <OpenCommentsBadge count={k.open_comment_count} />
                  </span>
                ),
              },
              {
                id: "kind",
                header: t`Kind`,
                className: "xl:w-28",
                skeletonWidth: "4rem",
                cell: (k) => <KindBadge kind={k.kind} />,
              },
              ...(showDivision
                ? [
                    {
                      id: "division",
                      header: t`Division`,
                      className: "max-w-48 wrap-anywhere xl:w-48",
                      skeletonWidth: "6rem",
                      cell: (k: KnowledgeItem) => <span dir="auto">{k.division_name}</span>,
                    },
                  ]
                : []),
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
              <div className="relative grid min-w-0 grid-cols-1 gap-2 rounded-xl border bg-card p-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="min-w-0">
                    <KnowledgeLink item={k} stretched />
                  </div>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">
                    {k.status === "draft" ? <DraftBadge /> : null}
                    <OpenCommentsBadge count={k.open_comment_count} />
                    <KindBadge kind={k.kind} />
                  </span>
                </div>
                <p className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
                  <span className="min-w-0 truncate">
                    {showDivision ? `${k.division_name} · ` : null}
                    {k.author.name}
                  </span>
                  <SharedCount count={k.shares_count} />
                  <UpdatedAt value={k.updated_at} className="relative z-10" />
                </p>
              </div>
            )}
            cardSkeletonClassName="h-[5.5rem]"
            empty={empty}
          />
        )}
      </div>
    </>
  );
}
