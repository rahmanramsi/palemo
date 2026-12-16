import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useBlocker, useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { HistoryIcon } from "lucide-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { isForbiddenError, isNotFoundError } from "@/api/client";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import type { KnowledgeDocumentVersionDetail } from "@/api/generated/model/knowledgeDocumentVersionDetail";
import { problemMessage } from "@/api/problem-messages";
import { Forbidden } from "@/app/access-pages";
import { listPathOfOrigin } from "@/app/navigation-origin";
import { useSession } from "@/app/session";
import { removeRecordTabs } from "@/app/workspace-tabs/store";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { KnowledgeNotFound } from "@/features/knowledge/components/knowledge-not-found";
import type { RestoreTarget } from "@/features/knowledge/components/restore-version-dialog";
import {
  EditorCanvasSkeleton,
  WordcraftEditor,
  type DocumentOpenContext,
  type WordcraftHandle,
  type WordcraftSource,
} from "@/features/knowledge/components/wordcraft-editor";
import {
  documentFileName,
  downloadKnowledgeDocument,
  fetchKnowledgeDocument,
  fetchKnowledgeVersionFile,
} from "@/features/knowledge/document";
import {
  closeEditorSession,
  rememberOpened,
  saveNamedVersion,
} from "@/features/knowledge/editor/api";
import { EditorTopBar, ViewerTopBar } from "@/features/knowledge/editor/editor-top-bar";
import { useEditorLinking } from "@/features/knowledge/editor/links";
import { useDocumentMenuActions } from "@/features/knowledge/editor/menu-actions";
import { templateMarkdown, type DocumentTemplate } from "@/features/knowledge/editor/templates";
import { useDocumentSession } from "@/features/knowledge/editor/use-document-session";
import { useDraftWatermark } from "@/features/knowledge/editor/watermark";
import { usePatchKnowledge, type KnowledgeChanges } from "@/features/knowledge/mutations";
import {
  forgetKnowledge,
  isKnowledgeId,
  knowledgeDocumentRoute,
  useKnowledgeItem,
} from "@/features/knowledge/queries";
import { downloadKnowledgeVersion, useKnowledgeVersion } from "@/features/knowledge/versions";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";
import { saveBlob } from "@/shared/lib/download";
import { useFormat } from "@/shared/lib/format";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { canEdit } from "@/shared/lib/permissions";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const DocumentConflictDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/document-conflict-dialog"),
);
const InfoSheet = lazyWithRetry(() => import("@/features/knowledge/components/info-sheet"));
const DetailsDialog = lazyWithRetry(() => import("@/features/knowledge/components/details-dialog"));
const ShareDialog = lazyWithRetry(() => import("@/features/knowledge/components/share-dialog"));
const NameVersionDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/name-version-dialog"),
);
const VersionHistorySheet = lazyWithRetry(
  () => import("@/features/knowledge/components/version-history-sheet"),
);
const KnowledgeLinkWorkDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/knowledge-link-work-dialog"),
);
const DeleteKnowledgeDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/delete-knowledge-dialog"),
);
const RestoreVersionDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/restore-version-dialog"),
);
const EditorLinkDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/editor-link-dialog"),
);
const EditorCommentsSheet = lazyWithRetry(
  () => import("@/features/knowledge/components/editor-comments-sheet"),
);
const CommentsSheet = lazyWithRetry(() => import("@/features/knowledge/components/comments-sheet"));
const ActivitySheet = lazyWithRetry(() => import("@/features/knowledge/components/activity-sheet"));
const ReadingFallback = lazyWithRetry(
  () => import("@/features/knowledge/components/reading-fallback"),
);
const TextAlternative = lazyWithRetry(() =>
  import("@/features/knowledge/components/knowledge-reading").then((m) => ({
    default: m.KnowledgeTextAlternative,
  })),
);

type Overlay =
  | "info"
  | "details"
  | "share"
  | "name"
  | "history"
  | "link"
  | "comments"
  | "activity"
  | "delete"
  | "restore"
  | null;

type CanvasView =
  | { kind: "editing" }
  | { kind: "viewing" }
  | { kind: "version"; version: KnowledgeDocumentVersionDetail };

const encoder = new TextEncoder();
const OPEN_OVERLAY =
  '[data-slot="dialog-content"], [data-slot="drawer-popup"], [data-slot="sheet-content"], [role="menu"], [role="alertdialog"], [role="listbox"]';

function hasDocument(item: KnowledgeDetail) {
  return item.document !== null || item.working_copy !== null;
}

function documentLanguage(locale: string): string {
  return locale.startsWith("id") ? "id-ID" : "en-US";
}

function isMacroEnabled(mediaType: string | undefined): boolean {
  return (mediaType ?? "").includes("macroEnabled");
}

function useCurrentSource(
  item: KnowledgeDetail,
  template: DocumentTemplate | undefined,
  readOnly: boolean,
) {
  const [opened] = useState(() => ({
    hasDocument: hasDocument(item),
    title: item.title,
    body: item.body_markdown === "" && template && !hasDocument(item) ? null : item.body_markdown,
    docm: isMacroEnabled(item.working_copy?.media_type ?? item.document?.media_type),
  }));
  const { i18n } = useLinguiRuntime();
  const [markdownSource] = useState<WordcraftSource>(() =>
    readOnly
      ? {
          name: documentFileName(opened.title, "md"),
          bytes: encoder.encode(opened.body ?? ""),
        }
      : {
          name: documentFileName(opened.title, "md"),
          bytes: encoder.encode(opened.body ?? templateMarkdown(i18n, template ?? "blank")),
          docxName: documentFileName(opened.title),
          startInFirstSection:
            opened.body === null && template !== undefined && template !== "blank",
          language: opened.body === null ? documentLanguage(i18n.locale) : undefined,
        },
  );
  const documentQuery = useQuery({
    queryKey: ["knowledge-document-bytes", item.id, item.version],
    queryFn: ({ signal }) => fetchKnowledgeDocument(item.id, signal),
    enabled: opened.hasDocument,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (!opened.hasDocument) return { source: markdownSource, error: null, retry: () => undefined };
  return {
    source: documentQuery.data
      ? {
          name: documentFileName(opened.title, opened.docm ? "docm" : "docx"),
          bytes: documentQuery.data,
        }
      : null,
    error: documentQuery.error,
    retry: () => void documentQuery.refetch(),
  };
}

function useVersionSource(item: KnowledgeDetail, version: KnowledgeDocumentVersionDetail | null) {
  const query = useQuery({
    queryKey: ["knowledge-version-bytes", item.id, version?.id],
    queryFn: ({ signal }) => fetchKnowledgeVersionFile(item.id, version?.id ?? "", signal),
    enabled: version !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (!version) return null;
  return {
    source: query.data
      ? {
          name: documentFileName(
            `${item.title} v${version.number}`,
            isMacroEnabled(version.media_type) ? "docm" : "docx",
          ),
          bytes: query.data,
        }
      : null,
    error: query.error,
    retry: () => void query.refetch(),
  };
}

function DocumentCanvas({
  item,
  view,
  template,
  author,
  editorRef,
  session,
  onShare,
  onOpenLink,
  onDocumentOpen,
  onDownload,
}: {
  item: KnowledgeDetail;
  view: CanvasView;
  template: DocumentTemplate | undefined;
  author: string;
  editorRef: RefObject<WordcraftHandle | null>;
  session: ReturnType<typeof useDocumentSession>;
  onShare: () => void;
  onOpenLink: (path: string) => void;
  onDocumentOpen: (context: DocumentOpenContext) => Promise<boolean>;
  onDownload: () => void;
}) {
  const { t } = useLingui();
  const [frozen] = useState(item);
  const readOnly = view.kind !== "editing";
  const [failed, setFailed] = useState(false);
  const current = useCurrentSource(frozen, template, readOnly);
  const version = useVersionSource(frozen, view.kind === "version" ? view.version : null);
  const source = version ?? current;
  const reading = view.kind === "version" ? view.version.reading : frozen.reading;
  if (source.error) {
    return (
      <ErrorState
        title={t`Document couldn’t be loaded`}
        error={source.error}
        onRetry={source.retry}
        className="h-full content-center"
      />
    );
  }
  const markdown =
    view.kind === "viewing" && !hasDocument(frozen) && frozen.body_markdown.trim()
      ? frozen.body_markdown
      : undefined;
  if (failed && readOnly && (reading || markdown)) {
    return (
      <Suspense fallback={<EditorCanvasSkeleton />}>
        <ReadingFallback reading={reading ?? null} markdown={markdown} onDownload={onDownload} />
      </Suspense>
    );
  }
  const ignore = () => undefined;
  return (
    <>
      {readOnly && reading && reading.blocks.length > 0 ? (
        <Suspense fallback={null}>
          <TextAlternative label={t`Document text`} blocks={reading.blocks} />
        </Suspense>
      ) : readOnly && markdown ? (
        <Suspense fallback={null}>
          <TextAlternative label={t`Document text`} markdown={markdown} />
        </Suspense>
      ) : null}
      <WordcraftEditor
        source={source.source}
        author={author}
        readOnly={readOnly}
        autoFocus
        onSave={readOnly ? ignore : session.onEditorSave}
        onDirtyChange={readOnly ? ignore : session.onDirtyChange}
        onFailed={() => setFailed(true)}
        {...(readOnly ? {} : { onActivity: session.onActivity, onDocumentOpen })}
        onShare={onShare}
        onOpenLink={onOpenLink}
        handleRef={editorRef}
        className="h-full min-h-0 rounded-none border-0"
      />
    </>
  );
}

function LeaveDialog({
  open,
  onStay,
  onLeave,
}: {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const { t } = useLingui();
  const stayRef = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onStay();
      }}
    >
      <AlertDialogContent initialFocus={stayRef}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t`Leave without saving?`}</AlertDialogTitle>
          <AlertDialogDescription>{t`Latest changes aren’t saved yet.`}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button ref={stayRef} type="button" variant="outline" onClick={onStay}>
            {t`Keep editing`}
          </Button>
          <Button type="button" variant="destructive" onClick={onLeave}>
            {t`Leave`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function useSessionLifetime(
  item: KnowledgeDetail,
  session: ReturnType<typeof useDocumentSession>,
  edited: RefObject<boolean>,
) {
  const queryClient = useQueryClient();
  const closed = useRef<Promise<{ discarded: boolean }> | null>(null);
  const id = item.id;
  const close = useCallback(() => {
    if (!edited.current) return Promise.resolve({ discarded: false });
    closed.current ??= session
      .enqueue(() => Promise.resolve())
      .then(() => closeEditorSession(queryClient, id));
    return closed.current;
  }, [session, queryClient, id, edited]);

  useEffect(() => {
    rememberOpened(queryClient, id);
  }, [queryClient, id]);

  const closeRef = useRef(close);
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (unmountTimer.current !== null) clearTimeout(unmountTimer.current);
    unmountTimer.current = null;
    const onPageHide = () => void closeRef.current();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      unmountTimer.current = setTimeout(() => void closeRef.current(), 0);
    };
  }, []);

  return { close };
}

function VersionBanner({
  item,
  version,
  onRestore,
}: {
  item: KnowledgeDetail;
  version: KnowledgeDocumentVersionDetail | undefined;
  onRestore: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const number = version?.number;
  const by = version?.created_by.name;
  const date = version ? format.timestampDate(version.created_at) : undefined;
  return (
    <div
      data-slot="version-banner"
      className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted px-3 py-2 text-sm text-muted-foreground"
    >
      <HistoryIcon aria-hidden="true" className="size-4 shrink-0" />
      <span className="font-medium text-foreground">
        {number === undefined ? t`Older version` : t`Version ${number}`}
        {version?.name ? ` · ${version.name}` : ""}
      </span>
      {by !== undefined && date !== undefined ? <span>{t`Saved ${date} by ${by}`}</span> : null}
      <Link
        to="/knowledge/$id"
        params={{ id: item.id }}
        search={{}}
        replace
        className="inline-flex min-h-6 items-center font-medium text-foreground underline underline-offset-4 pointer-coarse:min-h-11"
      >
        {t`Back to current version`}
      </Link>
      {onRestore && number !== undefined ? (
        <Button
          type="button"
          size="sm"
          className="ms-auto pointer-coarse:h-11"
          aria-disabled={version?.is_current || undefined}
          onClick={onRestore}
        >
          <HistoryIcon aria-hidden="true" data-icon="inline-start" />
          {t`Restore version ${number}`}
        </Button>
      ) : null}
    </div>
  );
}

function DocumentScreen({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const { template, version: versionId, from } = knowledgeDocumentRoute.useSearch();
  const compact = useIsMobile();
  const editable = canEdit(item);
  const [editing, setEditing] = useState(() => editable && item.status === "draft");
  const versionQuery = useKnowledgeVersion(item.id, versionId);
  const viewed = versionId !== undefined ? versionQuery.data : undefined;
  const viewingVersion = versionId !== undefined;
  const editingNow = editing && !viewingVersion;
  const edited = useRef(editingNow);
  const editingRef = useRef(editingNow);
  const editorRef = useRef<WordcraftHandle>(null);
  const watermark = useDraftWatermark(item.status === "draft", editorRef);
  const linking = useEditorLinking(editorRef);
  const session = useDocumentSession(item, editorRef, watermark.prepareUpload);
  const { onDocumentOpen: openWatermark } = watermark;
  const { attach: attachLinking } = linking;
  const onDocumentOpen = useCallback(
    (context: DocumentOpenContext) => {
      attachLinking(context);
      return openWatermark(context);
    },
    [attachLinking, openWatermark],
  );
  const { close } = useSessionLifetime(item, session, edited);
  const { patch } = usePatchKnowledge();
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [mounted, setMounted] = useState<ReadonlySet<Overlay>>(new Set());
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const [askLeave, setAskLeave] = useState(false);
  const [exporting, setExporting] = useState(false);
  const leaving = useRef(false);
  useRecordPageDocumentTitle(item.title, editingNow ? t`Edit` : t`Viewing`, t`Knowledge`);

  useEffect(() => {
    editingRef.current = editingNow;
    if (editingNow) edited.current = true;
  }, [editingNow]);

  useEffect(() => {
    if (viewed?.is_current) {
      void navigate({
        to: "/knowledge/$id",
        params: { id: item.id },
        search: {},
        replace: true,
      });
    }
  }, [viewed?.is_current, navigate, item.id]);

  const open = (next: Exclude<Overlay, null>) => {
    setMounted((prev) => new Set(prev).add(next));
    setOverlay(next);
  };
  const dismiss = () => {
    setOverlay(null);
    requestAnimationFrame(() => editorRef.current?.focus());
  };

  const flushIfEditing = () =>
    editingRef.current ? session.flush() : Promise.resolve(true as boolean);

  const goBack = async () => {
    leaving.current = true;
    const outcome = await close();
    if (outcome.discarded) {
      await navigate({ to: "/knowledge", replace: true });
      forgetKnowledge(queryClient, item.id);
      return;
    }
    if (canGoBack) router.history.back();
    else
      await router.navigate({ href: from ? listPathOfOrigin(from) : "/knowledge", replace: true });
  };

  const back = async () => {
    if (leaving.current) return;
    const saved = await flushIfEditing();
    if (!saved && session.hasUnsaved()) {
      setAskLeave(true);
      return;
    }
    await goBack();
  };

  const blocker = useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (leaving.current) return false;
      const sameDocument = current.pathname === next.pathname;
      const saved = await flushIfEditing();
      if (saved || !session.hasUnsaved()) {
        if (!sameDocument) {
          leaving.current = true;
          void close();
        }
        return false;
      }
      return true;
    },
    enableBeforeUnload: () => !leaving.current && session.hasUnsaved(),
    withResolver: true,
  });

  const backRef = useRef(back);
  const flushRef = useRef(flushIfEditing);
  useEffect(() => {
    backRef.current = back;
    flushRef.current = flushIfEditing;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void flushRef.current();
        return;
      }
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector(OPEN_OVERLAY)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      event.preventDefault();
      void backRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const apply = (changes: KnowledgeChanges) =>
    session.enqueue(() => patch(session.latest(), changes));

  const rename = async (title: string) => {
    try {
      await apply({ title });
      return true;
    } catch (e) {
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
      return false;
    }
  };

  const latestItem = session.latest();
  const fileTitle = viewed ? `${latestItem.title} v${viewed.number}` : latestItem.title;

  const runExport = () => {
    if (exporting || !editorRef.current) return;
    setExporting(true);
    editorRef.current
      .exportPdf(documentFileName(fileTitle, "pdf"))
      .catch((e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) }))
      .finally(() => setExporting(false));
  };

  const downloadDocx = async () => {
    try {
      if (viewed) {
        await downloadKnowledgeVersion(latestItem, viewed);
        return;
      }
      await flushIfEditing();
      await downloadKnowledgeDocument(session.latest());
    } catch (e) {
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
    }
  };

  const askRestore = (target: RestoreTarget) => {
    setRestoreTarget({ id: target.id, number: target.number });
    void flushIfEditing().then(() => open("restore"));
  };

  const startEditing = () => {
    edited.current = true;
    setEditing(true);
  };

  const openLink = (path: string) => void router.navigate({ href: path });

  const actions = useDocumentMenuActions({
    editable,
    editing: editingNow,
    canDownload: viewingVersion ? viewed !== undefined : hasDocument(latestItem),
    on: {
      info: () => open("info"),
      link: () => open("link"),
      comments: () => open("comments"),
      history: () => void flushIfEditing().then(() => open("history")),
      name: () => open("name"),
      activity: () => open("activity"),
      docx: () => void downloadDocx(),
      pdf: runExport,
      remove: () => open("delete"),
    },
  });

  const shareAllowed = editable && !viewingVersion;
  let view: CanvasView | null;
  if (viewingVersion) view = viewed ? { kind: "version", version: viewed } : null;
  else view = editingNow ? { kind: "editing" } : { kind: "viewing" };
  const canvasId = `${view?.kind ?? "pending"}:${versionId ?? "current"}:${canvasKey}`;

  let canvas: ReactNode;
  if (viewingVersion && versionQuery.isError) {
    canvas = (
      <ErrorState
        title={t`Version couldn’t be loaded`}
        error={versionQuery.error}
        onRetry={() => void versionQuery.refetch()}
        className="h-full content-center"
      />
    );
  } else if (view === null) {
    canvas = <EditorCanvasSkeleton />;
  } else {
    canvas = (
      <DocumentCanvas
        key={canvasId}
        item={item}
        view={view}
        template={template}
        author={me?.user.name ?? ""}
        editorRef={editorRef}
        session={session}
        onShare={() => open(shareAllowed ? "share" : "info")}
        onOpenLink={openLink}
        onDocumentOpen={onDocumentOpen}
        onDownload={() => void downloadDocx()}
      />
    );
  }

  return (
    <div
      data-slot="knowledge-editor"
      data-mode={editingNow ? "editing" : "viewing"}
      className="fixed inset-0 flex h-dvh flex-col overflow-hidden bg-background"
    >
      {editingNow ? (
        <EditorTopBar
          title={item.title}
          draft={item.status === "draft"}
          state={session.state}
          compact={compact}
          actions={actions}
          onBack={() => void back()}
          onRename={rename}
          onRetry={() => void session.flush()}
          onShare={() => open("share")}
          onUndo={() => editorRef.current?.undo()}
          onRedo={() => editorRef.current?.redo()}
          onLink={linking.start}
        />
      ) : (
        <ViewerTopBar
          title={item.title}
          draft={item.status === "draft"}
          compact={compact}
          actions={actions}
          onBack={() => void back()}
          onEdit={editable && !viewingVersion ? startEditing : undefined}
          onShare={shareAllowed ? () => open("share") : undefined}
        />
      )}
      {viewingVersion ? (
        <VersionBanner
          item={item}
          version={viewed}
          onRestore={editable && viewed ? () => askRestore(viewed) : undefined}
        />
      ) : null}
      <main className="relative min-h-0 flex-1" aria-label={t`Document`}>
        {canvas}
      </main>
      <LeaveDialog
        open={askLeave || blocker.status === "blocked"}
        onStay={() => {
          setAskLeave(false);
          blocker.reset?.();
        }}
        onLeave={() => {
          setAskLeave(false);
          leaving.current = true;
          void close();
          if (blocker.status === "blocked") blocker.proceed();
          else void goBack();
        }}
      />
      <Suspense fallback={null}>
        {session.conflict ? (
          <DocumentConflictDialog
            open
            pending={false}
            onOpenChange={(next) => {
              if (!next) void session.resolveConflict(false);
            }}
            onDownload={() => {
              const file = session.conflict?.file;
              if (file) saveBlob(file.bytes, file.name);
            }}
            onOverwrite={() => void session.resolveConflict(true)}
          />
        ) : null}
        {mounted.has("info") ? (
          <InfoSheet
            item={latestItem}
            open={overlay === "info"}
            onClose={dismiss}
            onEditDetails={editable ? () => open("details") : undefined}
          />
        ) : null}
        {mounted.has("details") ? (
          <DetailsDialog
            key={String(overlay === "details")}
            item={latestItem}
            open={overlay === "details"}
            onClose={dismiss}
            onSave={apply}
          />
        ) : null}
        {mounted.has("share") ? (
          <ShareDialog
            key={`${latestItem.status}:${overlay === "share"}`}
            item={latestItem}
            open={overlay === "share"}
            onClose={dismiss}
            onSave={async (changes) => {
              await apply(changes);
              toast.add({
                type: "success",
                title: changes.status ? t`Published` : t`Sharing saved`,
              });
            }}
          />
        ) : null}
        {mounted.has("name") ? (
          <NameVersionDialog
            key={String(overlay === "name")}
            open={overlay === "name"}
            onClose={dismiss}
            onSave={async (name, key) => {
              await session.flush();
              await session.enqueue(() =>
                saveNamedVersion(queryClient, session.latest(), name, key),
              );
              toast.add({ type: "success", title: t`Version saved` });
            }}
          />
        ) : null}
        {mounted.has("history") ? (
          <VersionHistorySheet
            item={latestItem}
            open={overlay === "history"}
            onClose={dismiss}
            viewedVersionId={versionId}
            editable={editable}
            linked
            onDownload={(version) =>
              void downloadKnowledgeVersion(latestItem, version).catch((e: unknown) =>
                toast.add({ type: "error", title: i18n._(problemMessage(e)) }),
              )
            }
            onRestore={askRestore}
          />
        ) : null}
        {mounted.has("restore") && restoreTarget ? (
          <RestoreVersionDialog
            item={latestItem}
            version={restoreTarget}
            open={overlay === "restore"}
            onOpenChange={(next) => {
              if (!next) dismiss();
            }}
            onRestored={() => {
              if (viewingVersion) {
                void navigate({
                  to: "/knowledge/$id",
                  params: { id: item.id },
                  search: {},
                  replace: true,
                });
              }
              setCanvasKey((k) => k + 1);
            }}
          />
        ) : null}
        {linking.request ? (
          <EditorLinkDialog
            item={latestItem}
            open
            selection={linking.request.selection}
            onInsert={linking.insert}
            onClose={linking.close}
          />
        ) : null}
        {mounted.has("comments") && editingNow ? (
          <EditorCommentsSheet
            title={latestItem.title}
            open={overlay === "comments"}
            editorRef={editorRef}
            onClose={dismiss}
          />
        ) : null}
        {mounted.has("comments") && !editingNow ? (
          <CommentsSheet item={latestItem} open={overlay === "comments"} onClose={dismiss} />
        ) : null}
        {mounted.has("activity") ? (
          <ActivitySheet item={latestItem} open={overlay === "activity"} onClose={dismiss} />
        ) : null}
        {mounted.has("link") ? (
          <KnowledgeLinkWorkDialog item={latestItem} open={overlay === "link"} onClose={dismiss} />
        ) : null}
        {mounted.has("delete") ? (
          <DeleteKnowledgeDialog
            item={latestItem}
            open={overlay === "delete"}
            onOpenChange={(next) => {
              if (!next) setOverlay(null);
            }}
            onDeleted={() => {
              leaving.current = true;
              removeRecordTabs(item.id);
              void navigate({ to: "/knowledge", replace: true }).then(() =>
                forgetKnowledge(queryClient, item.id),
              );
            }}
          />
        ) : null}
      </Suspense>
      {exporting ? <LoadingStatus label={t`Exporting PDF…`} /> : null}
    </div>
  );
}

function FullScreenState({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  return (
    <div className="fixed inset-0 flex h-dvh flex-col overflow-y-auto bg-background">
      <div className="flex h-14 shrink-0 items-center border-b px-3">
        <Link to="/knowledge" className={buttonVariants({ variant: "ghost" })}>
          {t`Back to Knowledge`}
        </Link>
      </div>
      <div className="mx-auto w-full max-w-3xl p-4">{children}</div>
    </div>
  );
}

function DocumentScreenSkeleton() {
  return (
    <div className="fixed inset-0 flex h-dvh flex-col bg-background">
      <div
        aria-hidden="true"
        className="flex h-14 shrink-0 items-center gap-1 border-b px-2 sm:gap-2 sm:px-3"
      >
        <SkeletonBlock className="size-9 shrink-0 rounded-md pointer-coarse:size-11" />
        <SkeletonBlock className="h-6 w-64 max-w-[50%] rounded-md" />
      </div>
      <div className="relative min-h-0 flex-1">
        <EditorCanvasSkeleton />
      </div>
      <LoadingStatus />
    </div>
  );
}

export function KnowledgeEditorPage() {
  const { t } = useLingui();
  const { id } = knowledgeDocumentRoute.useParams();
  const query = useKnowledgeItem(id);

  if (!isKnowledgeId(id) || isNotFoundError(query.error)) {
    return (
      <FullScreenState>
        <KnowledgeNotFound />
      </FullScreenState>
    );
  }
  if (isForbiddenError(query.error)) {
    return (
      <FullScreenState>
        <Forbidden embedded requestId={query.error.requestId} />
      </FullScreenState>
    );
  }
  if (query.data) return <DocumentScreen key={id} item={query.data} />;
  if (query.error) {
    return (
      <FullScreenState>
        <ErrorState
          title={t`Knowledge couldn’t be loaded`}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      </FullScreenState>
    );
  }
  return <DocumentScreenSkeleton />;
}
