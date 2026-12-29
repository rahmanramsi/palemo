import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { DownloadIcon, HistoryIcon, MoreHorizontalIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersion } from "@/api/generated/model/knowledgeDocumentVersion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useKnowledgeVersions, VERSION_PAGE_SIZE } from "@/features/knowledge/versions";
import { ErrorState } from "@/shared/async/error-state";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { DetailSection } from "@/shared/detail/detail-section";
import { RelativeTime } from "@/shared/display/relative-time";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const LOAD_AHEAD_OF_VIEWPORT_MARGIN = "200px 0px";

function useVisibleOnce<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (visible || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: LOAD_AHEAD_OF_VIEWPORT_MARGIN },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);
  return { ref, visible };
}

export function sizeInKb(bytes: number): number {
  return Math.max(1, Math.round(bytes / 1024));
}

const rowClass = "flex min-h-16 items-start justify-between gap-2 py-2";

function VersionRow({
  item,
  version,
  viewed,
  selected,
  editable,
  linked,
  onOpen,
  onDownload,
  onRestore,
}: {
  item: KnowledgeDetail;
  version: KnowledgeDocumentVersion;
  viewed: boolean;
  selected: boolean;
  editable: boolean;
  linked: boolean;
  onOpen: (() => void) | undefined;
  onDownload: (version: KnowledgeDocumentVersion) => void;
  onRestore: (version: KnowledgeDocumentVersion) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const number = version.number;
  const label = t`Version ${number}`;
  const sizeText = format.number(sizeInKb(version.size_bytes));
  const restoredFrom = version.restored_from_number;
  return (
    <li className={cn(rowClass, selected && "-mx-2 rounded-md border-transparent bg-muted px-2")}>
      <div className="grid min-w-0 gap-0.5 text-sm">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {linked ? (
            <Link
              to="/knowledge/$id"
              params={{ id: item.id }}
              search={version.is_current ? {} : { version: version.id }}
              replace
              activeOptions={{ exact: true, includeSearch: true }}
              aria-current={viewed ? "page" : undefined}
              onClick={onOpen}
              className={cn(
                "inline-flex min-h-6 items-center rounded-sm font-medium underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-foreground",
                viewed && "decoration-foreground decoration-2",
              )}
            >
              {label}
            </Link>
          ) : (
            <span className="inline-flex min-h-6 items-center font-medium">{label}</span>
          )}
          {version.is_current ? <Badge variant="secondary">{t`Current`}</Badge> : null}
        </span>
        {version.name ? (
          <span className="max-w-[40ch] min-w-0 font-medium [overflow-wrap:anywhere]">
            {version.name}
          </span>
        ) : null}
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-muted-foreground">
          <span className="max-w-[20ch] min-w-0 truncate" title={version.created_by.name}>
            {version.created_by.name}
          </span>
          <span aria-hidden="true">·</span>
          <RelativeTime timestamp={version.created_at} />
          <span aria-hidden="true">·</span>
          <span className="font-numeric whitespace-nowrap tabular-nums">{t`${sizeText} KB`}</span>
        </span>
        {restoredFrom !== null ? (
          <span className="text-xs text-muted-foreground">
            {t`Restored from version ${restoredFrom}`}
          </span>
        ) : null}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t`Actions for ${label}`}
              className="shrink-0 pointer-coarse:size-11"
            />
          }
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={() => onDownload(version)}>
            <DownloadIcon aria-hidden="true" />
            {t`Download .docx`}
          </DropdownMenuItem>
          {editable && !version.is_current ? (
            <DropdownMenuItem onClick={() => onRestore(version)}>
              <HistoryIcon aria-hidden="true" />
              {t`Restore version`}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function RowSkeletons({ count }: { count: number }) {
  return (
    <ul aria-hidden="true" className="grid divide-y">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={rowClass}>
          <div className="grid gap-2 pt-1">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-44" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function KnowledgeVersionHistory({
  item,
  viewedVersionId,
  editable,
  linked = true,
  bare = false,
  namedOnly = false,
  onOpen,
  onDownload,
  onRestore,
}: {
  item: KnowledgeDetail;
  viewedVersionId: string | undefined;
  editable: boolean;
  linked?: boolean;
  bare?: boolean;
  namedOnly?: boolean;
  onOpen?: () => void;
  onDownload: (version: KnowledgeDocumentVersion) => void;
  onRestore: (version: KnowledgeDocumentVersion) => void;
}) {
  const { t } = useLingui();
  const hasDocument = item.document !== null;
  const { ref, visible } = useVisibleOnce<HTMLDivElement>();
  const query = useKnowledgeVersions(item.id, hasDocument && visible, namedOnly);
  const versions = flattenPages(query.data);
  const expected = namedOnly ? 2 : Math.min(item.document?.version_number ?? 1, VERSION_PAGE_SIZE);

  let body;
  if (!hasDocument) {
    body = <p className="text-sm text-muted-foreground">{t`No versions yet`}</p>;
  } else if (query.isError && versions.length === 0) {
    body = (
      <ErrorState
        title={t`Version history couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
        className="py-6"
      />
    );
  } else if (!query.isSuccess) {
    body = <RowSkeletons count={expected} />;
  } else if (versions.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        {namedOnly ? t`No named versions` : t`No versions yet`}
      </p>
    );
  } else {
    body = (
      <div className="grid">
        <ul className="grid divide-y">
          {versions.map((version) => (
            <VersionRow
              key={version.id}
              item={item}
              version={version}
              viewed={
                viewedVersionId === undefined ? version.is_current : viewedVersionId === version.id
              }
              selected={viewedVersionId === version.id}
              editable={editable}
              linked={linked}
              onOpen={onOpen}
              onDownload={onDownload}
              onRestore={onRestore}
            />
          ))}
        </ul>
        <LoadMoreButton
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          fetchNextPage={query.fetchNextPage}
        >
          {t`Load more versions`}
        </LoadMoreButton>
      </div>
    );
  }

  if (bare) {
    return (
      <div ref={ref} className="min-w-0">
        {body}
      </div>
    );
  }

  return (
    <div ref={ref} className="min-w-0">
      <DetailSection id="knowledge-versions-heading" title={t`Version history`} card>
        {body}
      </DetailSection>
    </div>
  );
}
