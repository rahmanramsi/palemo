import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  Navigate,
  useBlocker,
  useCanGoBack,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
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
import { problemMessage } from "@/api/problem-messages";
import { Forbidden } from "@/app/access-pages";
import { useSession } from "@/app/session";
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
  WordcraftEditor,
  type DocumentOpenContext,
  type WordcraftHandle,
  type WordcraftSource,
} from "@/features/knowledge/components/wordcraft-editor";
import {
  documentFileName,
  downloadKnowledgeDocument,
  fetchKnowledgeDocument,
} from "@/features/knowledge/document";
import {
  closeEditorSession,
  rememberOpened,
  saveNamedVersion,
} from "@/features/knowledge/editor/api";
import { EditorTopBar } from "@/features/knowledge/editor/editor-top-bar";
import { useEditorLinking } from "@/features/knowledge/editor/links";
import { useEditorMenuActions } from "@/features/knowledge/editor/menu-actions";
import { templateMarkdown, type DocumentTemplate } from "@/features/knowledge/editor/templates";
import { useDocumentSession } from "@/features/knowledge/editor/use-document-session";
import { useDraftWatermark } from "@/features/knowledge/editor/watermark";
import { usePatchKnowledge, type KnowledgeChanges } from "@/features/knowledge/mutations";
import {
  forgetKnowledge,
  isKnowledgeId,
  knowledgeEditRoute,
  useKnowledgeItem,
} from "@/features/knowledge/queries";
import { downloadKnowledgeVersion } from "@/features/knowledge/versions";
import { removeRecordTabs } from "@/app/workspace-tabs/store";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";
import { saveBlob } from "@/shared/lib/download";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { canEdit } from "@/shared/lib/permissions";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const DocumentConflictDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/document-conflict-dialog"),
);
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

type Overlay =
  "details" | "share" | "name" | "history" | "link" | "comments" | "delete" | "restore" | null;

const encoder = new TextEncoder();
const OPEN_OVERLAY =
  '[data-slot="dialog-content"], [data-slot="drawer-popup"], [data-slot="sheet-content"], [role="menu"], [role="alertdialog"], [role="listbox"]';

function hasDocument(item: KnowledgeDetail) {
  return item.document !== null || item.working_copy !== null;
}

function documentLanguage(locale: string): string {
  return locale.startsWith("id") ? "id-ID" : "en-US";
}

function useEditorSource(item: KnowledgeDetail, template: DocumentTemplate | undefined) {
  const [opened] = useState(() => ({
    hasDocument: hasDocument(item),
    title: item.title,
    body: item.body_markdown === "" && template && !hasDocument(item) ? null : item.body_markdown,
    docm: (item.working_copy?.media_type ?? item.document?.media_type ?? "").includes(
      "macroEnabled",
    ),
  }));
  const { i18n } = useLinguiRuntime();
  const [markdownSource] = useState<WordcraftSource>(() => ({
    name: documentFileName(opened.title, "md"),
    bytes: encoder.encode(opened.body ?? templateMarkdown(i18n, template ?? "blank")),
    docxName: documentFileName(opened.title),
    startInFirstSection: opened.body === null && template !== undefined && template !== "blank",
    language: opened.body === null ? documentLanguage(i18n.locale) : undefined,
  }));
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

function EditorCanvas({
  item,
  template,
  author,
  editorRef,
  session,
  onShare,
  onDocumentOpen,
}: {
  item: KnowledgeDetail;
  template: DocumentTemplate | undefined;
  author: string;
  editorRef: RefObject<WordcraftHandle | null>;
  session: ReturnType<typeof useDocumentSession>;
  onShare: () => void;
  onDocumentOpen: (context: DocumentOpenContext) => Promise<boolean>;
}) {
  const { t } = useLingui();
  const [frozen] = useState(item);
  const source = useEditorSource(frozen, template);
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
  return (
    <WordcraftEditor
      source={source.source}
      author={author}
      autoFocus
      onSave={session.onEditorSave}
      onDirtyChange={session.onDirtyChange}
      onActivity={session.onActivity}
      onShare={onShare}
      onDocumentOpen={onDocumentOpen}
      handleRef={editorRef}
      className="h-full min-h-0 rounded-none border-0"
    />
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

function useSessionLifetime(item: KnowledgeDetail, session: ReturnType<typeof useDocumentSession>) {
  const queryClient = useQueryClient();
  const closed = useRef<Promise<{ discarded: boolean }> | null>(null);
  const id = item.id;
  const close = useCallback(() => {
    closed.current ??= session
      .enqueue(() => Promise.resolve())
      .then(() => closeEditorSession(queryClient, id));
    return closed.current;
  }, [session, queryClient, id]);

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

function EditorScreen({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const queryClient = useQueryClient();
  const { me } = useSession();
  const { template } = knowledgeEditRoute.useSearch();
  const compact = useIsMobile();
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
  const { close } = useSessionLifetime(item, session);
  const { patch } = usePatchKnowledge();
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [mounted, setMounted] = useState<ReadonlySet<Overlay>>(new Set());
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const [askLeave, setAskLeave] = useState(false);
  const [exporting, setExporting] = useState(false);
  const leaving = useRef(false);
  useRecordPageDocumentTitle(item.title, t`Edit`, t`Knowledge`);

  const open = (next: Exclude<Overlay, null>) => {
    setMounted((prev) => new Set(prev).add(next));
    setOverlay(next);
  };
  const dismiss = () => {
    setOverlay(null);
    requestAnimationFrame(() => editorRef.current?.focus());
  };

  const goBack = async () => {
    leaving.current = true;
    const outcome = await close();
    if (outcome.discarded) {
      await navigate({ to: "/knowledge", replace: true });
      forgetKnowledge(queryClient, item.id);
      return;
    }
    if (canGoBack) router.history.back();
    else await navigate({ to: "/knowledge/$id", params: { id: item.id }, replace: true });
  };

  const back = async () => {
    if (leaving.current) return;
    const saved = await session.flush();
    if (!saved && session.hasUnsaved()) {
      setAskLeave(true);
      return;
    }
    await goBack();
  };

  const blocker = useBlocker({
    shouldBlockFn: async () => {
      if (leaving.current) return false;
      const saved = await session.flush();
      if (saved || !session.hasUnsaved()) {
        leaving.current = true;
        void close();
        return false;
      }
      return true;
    },
    enableBeforeUnload: () => !leaving.current && session.hasUnsaved(),
    withResolver: true,
  });

  const backRef = useRef(back);
  const flushRef = useRef(session.flush);
  useEffect(() => {
    backRef.current = back;
    flushRef.current = session.flush;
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

  const runExport = () => {
    if (exporting || !editorRef.current) return;
    setExporting(true);
    editorRef.current
      .exportPdf(documentFileName(item.title, "pdf"))
      .catch((e: unknown) => toast.add({ type: "error", title: i18n._(problemMessage(e)) }))
      .finally(() => setExporting(false));
  };

  const downloadDocx = async () => {
    try {
      await session.flush();
      await downloadKnowledgeDocument(session.latest());
    } catch (e) {
      toast.add({ type: "error", title: i18n._(problemMessage(e)) });
    }
  };

  const latestItem = session.latest();

  const actions = useEditorMenuActions({
    canDownload: hasDocument(latestItem),
    on: {
      details: () => open("details"),
      link: () => open("link"),
      comments: () => open("comments"),
      history: () => void session.flush().then(() => open("history")),
      name: () => open("name"),
      docx: () => void downloadDocx(),
      pdf: runExport,
      remove: () => open("delete"),
    },
  });

  return (
    <div
      data-slot="knowledge-editor"
      className="fixed inset-0 flex h-dvh flex-col overflow-hidden bg-background"
    >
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
      <main className="relative min-h-0 flex-1" aria-label={t`Document`}>
        <EditorCanvas
          key={canvasKey}
          item={item}
          template={template}
          author={me?.user.name ?? ""}
          editorRef={editorRef}
          session={session}
          onShare={() => open("share")}
          onDocumentOpen={onDocumentOpen}
        />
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
            viewedVersionId={undefined}
            editable
            linked={false}
            onDownload={(version) =>
              void downloadKnowledgeVersion(latestItem, version).catch((e: unknown) =>
                toast.add({ type: "error", title: i18n._(problemMessage(e)) }),
              )
            }
            onRestore={(version) => {
              setRestoreTarget({ id: version.id, number: version.number });
              void session.flush().then(() => open("restore"));
            }}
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
            onRestored={() => setCanvasKey((k) => k + 1)}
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
        {mounted.has("comments") ? (
          <EditorCommentsSheet
            title={latestItem.title}
            open={overlay === "comments"}
            editorRef={editorRef}
            onClose={dismiss}
          />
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

export function KnowledgeEditorPage() {
  const { t } = useLingui();
  const { id } = knowledgeEditRoute.useParams();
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
  if (query.data) {
    if (!canEdit(query.data)) return <Navigate to="/knowledge/$id" params={{ id }} replace />;
    return <EditorScreen key={id} item={query.data} />;
  }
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
  return (
    <div className="fixed inset-0 flex h-dvh flex-col bg-background" aria-hidden="true">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
        <SkeletonBlock className="size-9 rounded-md" />
        <SkeletonBlock className="h-6 w-64 rounded-md" />
      </div>
      <SkeletonBlock className="m-4 flex-1 rounded-lg" />
      <LoadingStatus />
    </div>
  );
}
