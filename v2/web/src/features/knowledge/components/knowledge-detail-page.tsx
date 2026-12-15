import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { HistoryIcon, ListTreeIcon, PencilIcon, Share2Icon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersionDetail } from "@/api/generated/model/knowledgeDocumentVersionDetail";
import type { KnowledgeReading as KnowledgeReadingData } from "@/api/generated/model/knowledgeReading";
import { problemMessage } from "@/api/problem-messages";
import { removeRecordTabs } from "@/app/workspace-tabs/store";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast-manager";
import { OpenCommentsBadge } from "@/features/knowledge/components/comment-list";
import { DraftBadge, UpdatedAt } from "@/features/knowledge/components/knowledge-cells";
import { UsedInChips } from "@/features/knowledge/components/knowledge-linked-targets";
import {
  documentOutline,
  KnowledgeReading,
  type OutlineEntry,
} from "@/features/knowledge/components/knowledge-reading";
import type { RestoreTarget } from "@/features/knowledge/components/restore-version-dialog";
import { downloadKnowledgeDocument } from "@/features/knowledge/document";
import { rememberOpened } from "@/features/knowledge/editor/api";
import { useReadMenuActions } from "@/features/knowledge/editor/menu-actions";
import { usePatchKnowledge, type KnowledgeChanges } from "@/features/knowledge/mutations";
import {
  DRAFT_WATERMARK,
  knowledgeKindDescriptions,
  knowledgeKindLabels,
} from "@/features/knowledge/labels";
import {
  forgetKnowledge,
  isKnowledgeId,
  knowledgeDetailRoute,
  useKnowledgeItem,
} from "@/features/knowledge/queries";
import { downloadKnowledgeVersion, useKnowledgeVersion } from "@/features/knowledge/versions";
import { ErrorState } from "@/shared/async/error-state";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailPage } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { recallListSearch } from "@/shared/lib/list-memory";
import { canEdit, usePermissions } from "@/shared/lib/permissions";
import { useSession } from "@/app/session";

const DeleteKnowledgeDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/delete-knowledge-dialog"),
);
const RestoreVersionDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/restore-version-dialog"),
);
const ShareDialog = lazyWithRetry(() => import("@/features/knowledge/components/share-dialog"));
const VersionHistorySheet = lazyWithRetry(
  () => import("@/features/knowledge/components/version-history-sheet"),
);
const ActivitySheet = lazyWithRetry(() => import("@/features/knowledge/components/activity-sheet"));
const CommentsSheet = lazyWithRetry(() => import("@/features/knowledge/components/comments-sheet"));
const KnowledgeLinkWorkDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/knowledge-link-work-dialog"),
);

type Overlay = "share" | "history" | "activity" | "comments" | "link" | "delete" | "restore" | null;

function ReadingBody({
  reading,
  onDownload,
}: {
  reading: KnowledgeReadingData;
  onDownload: () => void;
}) {
  const { t } = useLingui();
  return (
    <>
      <KnowledgeReading blocks={reading.blocks} />
      {reading.truncated ? (
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground print:hidden">
          {t`Preview shortened`}
          <Button type="button" variant="link" className="h-auto p-0" onClick={onDownload}>
            {t`Download DOCX`}
          </Button>
        </p>
      ) : null}
    </>
  );
}

function ReadingSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-3">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className={i % 4 === 3 ? "h-5 w-2/3" : "h-5 w-full"} />
      ))}
    </div>
  );
}

function OlderVersionBanner({
  item,
  version,
  failed,
}: {
  item: KnowledgeDetail;
  version: KnowledgeDocumentVersionDetail | undefined;
  failed: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const by = version?.created_by.name;
  const date = version ? format.timestampDate(version.created_at) : undefined;
  const number = version?.number;
  return (
    <DetailBanner icon={HistoryIcon}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {failed ? null : (
          <span className="font-medium text-foreground">
            {number === undefined ? t`Older version` : t`Version ${number}`}
            {version?.name ? ` · ${version.name}` : ""}
          </span>
        )}
        {by !== undefined && date !== undefined ? <span>{t`Saved ${date} by ${by}`}</span> : null}
        <Link
          to="/knowledge/$id"
          params={{ id: item.id }}
          search={{}}
          activeOptions={{ exact: true, includeSearch: true }}
          className="inline-flex min-h-6 items-center font-medium text-foreground underline underline-offset-4"
        >
          {t`Back to current version`}
        </Link>
      </span>
    </DetailBanner>
  );
}

function scrollToHeading(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
}

function TableOfContents({ outline }: { outline: readonly OutlineEntry[] }) {
  const { t } = useLingui();
  const top = Math.min(...outline.map((e) => e.level));
  return (
    <nav
      aria-labelledby="knowledge-toc-heading"
      className="sticky top-[calc(var(--shell-header-h,4rem)+1.5rem)] hidden max-h-[calc(100dvh-8rem)] overflow-y-auto lg:block print:hidden"
    >
      <h2 id="knowledge-toc-heading" className="mb-2 text-sm font-semibold">
        {t`Contents`}
      </h2>
      <ul className="grid gap-0.5 border-s text-sm">
        {outline.map((entry) => (
          <li key={entry.id}>
            <a
              href={`#${entry.id}`}
              onClick={(event) => {
                event.preventDefault();
                scrollToHeading(entry.id);
              }}
              style={{ paddingInlineStart: `${0.75 + (entry.level - top) * 0.75}rem` }}
              className="-ms-px block border-s border-transparent py-1 pe-2 text-muted-foreground [overflow-wrap:anywhere] hover:border-foreground hover:text-foreground focus-visible:text-foreground"
            >
              {entry.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function ContentsMenu({ outline }: { outline: readonly OutlineEntry[] }) {
  const { t } = useLingui();
  return (
    <div className="lg:hidden print:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="sm" className="pointer-coarse:h-11" />}
        >
          <ListTreeIcon aria-hidden="true" data-icon="inline-start" />
          {t`Contents`}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[60dvh] w-72 overflow-y-auto">
          {outline.map((entry) => (
            <DropdownMenuItem
              key={entry.id}
              onClick={() => requestAnimationFrame(() => scrollToHeading(entry.id))}
              className={entry.level > 1 ? "ps-6" : undefined}
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{entry.text}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function SharingStatus({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  if (item.status === "draft") return <Badge variant="outline">{t`Draft · Only you`}</Badge>;
  const extra = item.shares.length;
  const division = item.division_name;
  return (
    <Badge
      variant="secondary"
      className="max-w-56"
      title={item.shares.map((s) => s.name).join(", ")}
    >
      <span className="truncate">
        {extra === 0 ? t`Division ${division}` : t`Division ${division} + ${extra}`}
      </span>
    </Badge>
  );
}

function PrintWatermark() {
  const { i18n } = useLinguiRuntime();
  return (
    <div
      aria-hidden="true"
      data-slot="print-watermark"
      className="pointer-events-none fixed inset-0 z-50 hidden place-items-center print:grid"
    >
      <span className="-rotate-45 font-heading text-[9rem] font-bold tracking-widest text-black/10 select-none">
        {i18n._(DRAFT_WATERMARK)}
      </span>
    </div>
  );
}

function MetaLine({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const by = item.updated_by.name;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
      <span title={i18n._(knowledgeKindDescriptions[item.kind])}>
        {i18n._(knowledgeKindLabels[item.kind])}
      </span>
      <span aria-hidden="true">·</span>
      <span className="max-w-[30ch] truncate" title={item.division_name}>
        {item.division_name}
      </span>
      <span aria-hidden="true">·</span>
      <span className="[overflow-wrap:anywhere]">
        {t`Updated`} <UpdatedAt value={item.updated_at} /> {t`by ${by}`}
      </span>
      {item.open_comment_count > 0 ? (
        <>
          <span aria-hidden="true">·</span>
          <OpenCommentsBadge count={item.open_comment_count} />
        </>
      ) : null}
    </span>
  );
}

function KnowledgeArticle({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const search = knowledgeDetailRoute.useSearch();
  const viewedVersionId = search.version;
  const viewingVersion = viewedVersionId !== undefined;
  const versionQuery = useKnowledgeVersion(item.id, viewedVersionId);
  const viewed = viewingVersion ? versionQuery.data : undefined;
  const versionFailed = viewingVersion && !viewed && versionQuery.isError;
  const restoredFromVersionView = useRef(false);
  const previousVersionId = useRef(viewedVersionId);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [mounted, setMounted] = useState<ReadonlySet<Overlay>>(new Set());
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
  const [downloading, setDownloading] = useState(false);
  const { patch } = usePatchKnowledge();
  const editable = canEdit(item);
  const hasDocument = item.document !== null || item.working_copy !== null;
  const isAuthor = me?.user.id === item.author.id;
  const lines = Math.min(24, Math.max(3, Math.ceil(item.body_markdown.length / 90)));

  const open = (next: Exclude<Overlay, null>) => {
    setMounted((prev) => new Set(prev).add(next));
    setOverlay(next);
  };
  const close = () => setOverlay(null);

  useEffect(() => {
    rememberOpened(queryClient, item.id);
  }, [queryClient, item.id]);

  useEffect(() => {
    if (viewed?.is_current) {
      void navigate({ to: "/knowledge/$id", params: { id: item.id }, search: {}, replace: true });
    }
  }, [viewed?.is_current, navigate, item.id]);

  useEffect(() => {
    if (previousVersionId.current === viewedVersionId) return;
    previousVersionId.current = viewedVersionId;
    document.getElementById(PAGE_HEADING_ID)?.focus({ preventScroll: true });
  }, [viewedVersionId]);

  const runDownload = (start: () => Promise<void>) => {
    if (downloading) return;
    setDownloading(true);
    start()
      .catch((e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) }))
      .finally(() => setDownloading(false));
  };
  const download = () => runDownload(() => downloadKnowledgeDocument(item));
  const downloadVersion = (version: Parameters<typeof downloadKnowledgeVersion>[1]) =>
    runDownload(() => downloadKnowledgeVersion(item, version));
  const downloadViewed = () => {
    if (viewed) downloadVersion(viewed);
  };
  const askRestore = (version: RestoreTarget) => {
    setRestoreTarget({ id: version.id, number: version.number });
    open("restore");
  };
  const exportPdf = () => {
    const root = document.documentElement;
    root.dataset.print = "knowledge";
    const done = () => {
      delete root.dataset.print;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  };
  const share = async (changes: KnowledgeChanges) => {
    await patch(item, changes);
    toast.add({ type: "success", title: changes.status ? t`Published` : t`Sharing saved` });
  };

  const reading = viewingVersion ? viewed?.reading : item.reading;
  const outline = reading && !versionFailed ? documentOutline(reading.blocks) : [];

  let body: ReactNode;
  if (viewingVersion) {
    if (viewed) {
      body = viewed.reading ? (
        <ReadingBody reading={viewed.reading} onDownload={downloadViewed} />
      ) : (
        <p className="text-sm text-muted-foreground">{t`No preview for this document`}</p>
      );
    } else if (versionQuery.isError) {
      body = (
        <ErrorState
          title={t`Version couldn’t be loaded`}
          error={versionQuery.error}
          onRetry={() => void versionQuery.refetch()}
        />
      );
    } else {
      body = <ReadingSkeleton />;
    }
  } else if (item.reading) {
    body = <ReadingBody reading={item.reading} onDownload={download} />;
  } else if (hasDocument) {
    body = <p className="text-sm text-muted-foreground">{t`No preview for this document`}</p>;
  } else if (item.body_markdown.trim()) {
    body = <LazySafeMarkdown fallbackLines={lines}>{item.body_markdown}</LazySafeMarkdown>;
  } else {
    body = <p className="text-sm text-muted-foreground">{t`No text yet`}</p>;
  }

  const canShare = editable && !viewingVersion;
  const shareIsPrimary = canShare && isAuthor && item.status === "draft";
  let primaryAction: ReactNode = null;
  if (viewingVersion) {
    const restoreNumber = viewed?.number;
    primaryAction =
      editable && !versionFailed ? (
        <Button
          type="button"
          className="pointer-coarse:h-11"
          aria-disabled={!viewed || viewed.is_current || undefined}
          onClick={() => {
            if (viewed && !viewed.is_current) askRestore(viewed);
          }}
        >
          <HistoryIcon aria-hidden="true" data-icon="inline-start" />
          {restoreNumber === undefined
            ? t`Restore this version`
            : t`Restore version ${restoreNumber}`}
        </Button>
      ) : null;
  } else if (editable) {
    primaryAction = (
      <Link
        to="/knowledge/$id/edit"
        params={{ id: item.id }}
        className={buttonVariants({
          variant: shareIsPrimary ? "outline" : "default",
          className: "pointer-coarse:h-11",
        })}
      >
        <PencilIcon aria-hidden="true" data-icon="inline-start" />
        {t`Edit`}
      </Link>
    );
  }

  const shareControls = canShare ? (
    <span className="flex items-center gap-2">
      <span className="max-md:hidden">
        <SharingStatus item={item} />
      </span>
      <Button
        type="button"
        variant={shareIsPrimary ? "default" : "outline"}
        className="pointer-coarse:h-11 max-sm:w-11 max-sm:px-0"
        aria-label={t`Share`}
        onClick={() => open("share")}
      >
        <Share2Icon aria-hidden="true" data-icon="inline-start" className="max-sm:m-0" />
        <span className="max-sm:hidden">{t`Share`}</span>
      </Button>
    </span>
  ) : null;
  const context =
    canShare || item.linked_targets.length > 0 ? (
      <div className="grid gap-2">
        {canShare ? (
          <span className="md:hidden">
            <SharingStatus item={item} />
          </span>
        ) : null}
        {item.linked_targets.length > 0 ? <UsedInChips item={item} /> : null}
      </div>
    ) : undefined;

  let docx: (() => void) | null = null;
  if (viewingVersion) docx = viewed ? downloadViewed : null;
  else if (hasDocument) docx = download;
  const actions = useReadMenuActions({
    editable,
    on: {
      docx,
      pdf: exportPdf,
      history: () => open("history"),
      link: () => open("link"),
      comments: () => open("comments"),
      activity: () => open("activity"),
      remove: () => open("delete"),
    },
  });

  return (
    <DetailPage
      title={item.title}
      module={t`Knowledge`}
      crumbs={[
        {
          label: t`Knowledge`,
          link: { to: "/knowledge", search: recallListSearch("/knowledge", {}) },
        },
      ]}
      status={item.status === "draft" ? <DraftBadge /> : undefined}
      meta={<MetaLine item={item} />}
      metaLinesOnPhone={2}
      context={context}
      activity={shareControls}
      primaryAction={primaryAction}
      overflowActions={actions}
      banner={
        viewingVersion ? (
          <OlderVersionBanner item={item} version={viewed} failed={versionFailed} />
        ) : null
      }
      main={
        <div
          className={
            outline.length > 0
              ? "grid min-w-0 gap-8 lg:grid-cols-[minmax(0,72ch)_minmax(12rem,16rem)] lg:items-start lg:justify-between"
              : "grid min-w-0"
          }
        >
          <article
            data-print-root
            aria-labelledby={PAGE_HEADING_ID}
            className="grid max-w-[72ch] min-w-0 content-start gap-3"
          >
            {outline.length > 0 ? <ContentsMenu outline={outline} /> : null}
            <h1 className="hidden font-heading text-2xl font-bold print:block">{item.title}</h1>
            {item.status === "draft" && !viewingVersion ? <PrintWatermark /> : null}
            {body}
          </article>
          {outline.length > 0 ? <TableOfContents outline={outline} /> : null}
        </div>
      }
    >
      <Suspense fallback={null}>
        {mounted.has("share") ? (
          <ShareDialog
            key={`${item.status}:${overlay === "share"}`}
            item={item}
            open={overlay === "share"}
            onClose={close}
            onSave={share}
          />
        ) : null}
        {mounted.has("history") ? (
          <VersionHistorySheet
            item={item}
            open={overlay === "history"}
            onClose={close}
            viewedVersionId={viewedVersionId}
            editable={editable}
            linked
            onDownload={downloadVersion}
            onRestore={askRestore}
          />
        ) : null}
        {mounted.has("comments") ? (
          <CommentsSheet item={item} open={overlay === "comments"} onClose={close} />
        ) : null}
        {mounted.has("activity") ? (
          <ActivitySheet item={item} open={overlay === "activity"} onClose={close} />
        ) : null}
        {mounted.has("link") ? (
          <KnowledgeLinkWorkDialog item={item} open={overlay === "link"} onClose={close} />
        ) : null}
        {mounted.has("delete") ? (
          <DeleteKnowledgeDialog
            item={item}
            open={overlay === "delete"}
            onOpenChange={(next) => {
              if (!next) close();
            }}
            onDeleted={() => {
              removeRecordTabs(item.id);
              void navigate({ to: "/knowledge" }).then(() => forgetKnowledge(queryClient, item.id));
            }}
          />
        ) : null}
        {mounted.has("restore") && restoreTarget ? (
          <RestoreVersionDialog
            item={item}
            version={restoreTarget}
            open={overlay === "restore"}
            onOpenChange={(next) => {
              if (!next) close();
            }}
            finalFocus={() => {
              if (!restoredFromVersionView.current) return true;
              restoredFromVersionView.current = false;
              return document.getElementById(PAGE_HEADING_ID) ?? true;
            }}
            onRestored={() => {
              if (viewingVersion) {
                restoredFromVersionView.current = true;
                void navigate({ to: "/knowledge/$id", params: { id: item.id }, search: {} });
              }
            }}
          />
        ) : null}
      </Suspense>
    </DetailPage>
  );
}

export function KnowledgeDetailPage() {
  const { t } = useLingui();
  const { id } = knowledgeDetailRoute.useParams();
  const query = useKnowledgeItem(id);
  const perms = usePermissions();
  if (query.data && isKnowledgeId(id)) return <KnowledgeArticle item={query.data} />;
  return (
    <DetailFallback
      actions={perms?.create_knowledge === true ? "row" : false}
      query={query}
      validId={isKnowledgeId(id)}
      objectName={t`Knowledge`}
      errorTitle={t`Knowledge couldn’t be loaded`}
      facts={0}
      unavailable={{
        title: t`Knowledge not available`,
        list: { label: t`Go to Knowledge`, link: { to: "/knowledge" } },
      }}
    />
  );
}
