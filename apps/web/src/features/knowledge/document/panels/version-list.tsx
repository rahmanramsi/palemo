import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { DownloadIcon, HistoryIcon, MoreHorizontalIcon } from "lucide-react";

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
import { PersonTime } from "@/shared/display/person-time";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function sizeInKb(bytes: number): number {
  return Math.max(1, Math.round(bytes / 1024));
}

function VersionRow({
  item,
  version,
  viewed,
  current,
  editable,
  onOpen,
  onDownload,
  onRestore,
}: {
  item: KnowledgeDetail;
  version: KnowledgeDocumentVersion;
  viewed: boolean;
  current: boolean;
  editable: boolean;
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
    <li
      className={cn(
        "flex items-start gap-1 rounded-lg pe-1",
        viewed ? "bg-selected" : "pointer-fine:hover:bg-muted/60",
      )}
    >
      <Link
        to="/knowledge/$id"
        params={{ id: item.id }}
        search={current ? {} : { version: version.id }}
        replace
        activeOptions={{ exact: true, includeSearch: true }}
        aria-current={viewed ? "page" : undefined}
        onClick={onOpen}
        className="grid min-w-0 flex-1 gap-0.5 rounded-lg px-2 py-2 text-sm"
      >
        <span className="flex flex-wrap items-center gap-2 font-medium">
          {label}
          {current ? <Badge variant="secondary">{t`Current`}</Badge> : null}
        </span>
        {version.name ? (
          <span className="min-w-0 [overflow-wrap:anywhere]">{version.name}</span>
        ) : null}
        <span className="text-[0.8125rem] text-muted-foreground">
          <PersonTime name={version.created_by.name} at={version.created_at} />
        </span>
        <span className="text-[0.8125rem] text-muted-foreground tabular-nums">{t`${sizeText} KB`}</span>
        {restoredFrom !== null ? (
          <span className="text-[0.8125rem] text-muted-foreground">
            {t`Restored from version ${restoredFrom}`}
          </span>
        ) : null}
      </Link>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={t`Actions for ${label}`}
              className="mt-1 shrink-0 text-muted-foreground pointer-coarse:size-11"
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
          {editable && !current ? (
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
    <ul aria-hidden="true" className="grid gap-0.5">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="grid h-20 content-start gap-2 pt-2.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-44" />
        </li>
      ))}
    </ul>
  );
}

export function VersionList({
  item,
  viewedVersionId,
  editable,
  namedOnly,
  onOpen,
  onDownload,
  onRestore,
}: {
  item: KnowledgeDetail;
  viewedVersionId: string | undefined;
  editable: boolean;
  namedOnly: boolean;
  onOpen: (() => void) | undefined;
  onDownload: (version: KnowledgeDocumentVersion) => void;
  onRestore: (version: KnowledgeDocumentVersion) => void;
}) {
  const { t } = useLingui();
  const saved = item.document !== null;
  const textIsSaved = item.working_copy === null;
  const query = useKnowledgeVersions(item.id, saved, namedOnly);
  const versions = flattenPages(query.data);
  const none = <p className="text-sm text-muted-foreground">{t`No versions yet`}</p>;
  if (!saved) return none;
  if (query.isError && versions.length === 0) {
    return (
      <ErrorState
        title={t`Version history couldn’t be loaded`}
        error={query.error}
        onRetry={() => void query.refetch()}
        className="py-6"
      />
    );
  }
  if (!query.isSuccess) {
    const expected = Math.min(item.document?.version_number ?? 1, VERSION_PAGE_SIZE);
    return <RowSkeletons count={namedOnly ? 2 : expected} />;
  }
  if (versions.length === 0) {
    return namedOnly ? (
      <p className="text-sm text-muted-foreground">{t`No named versions`}</p>
    ) : (
      none
    );
  }
  return (
    <div className="-mx-2">
      <ul className="grid gap-0.5">
        {versions.map((version) => (
          <VersionRow
            key={version.id}
            item={item}
            version={version}
            current={version.is_current && textIsSaved}
            viewed={
              viewedVersionId === undefined
                ? version.is_current && textIsSaved
                : viewedVersionId === version.id
            }
            editable={editable}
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
