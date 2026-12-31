import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { isConflictError, isPreconditionRequiredError } from "@/api/client";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { usePinDetailAction } from "@/app/shell/pins-section/pin-menu";
import { CommentToolContext } from "@/features/knowledge/canvas/comments/comment-context";
import {
  ContentMovedOnError,
  DocumentPassages,
} from "@/features/knowledge/canvas/comments/document-passages";
import { useDocumentComments } from "@/features/knowledge/canvas/comments/use-document-comments";
import type { CanvasDocument } from "@/features/knowledge/canvas/editor-library";
import type { DocumentEditorHandle } from "@/features/knowledge/canvas/document-editor";
import { DesktopDocument } from "@/features/knowledge/canvas/page/desktop-document";
import {
  mediaBaseOf,
  useCurrentContent,
  useVersionContent,
} from "@/features/knowledge/canvas/page/document-content";
import { documentText } from "@/features/knowledge/canvas/page/document-text";
import WordImportDialogs, { useWordImport } from "@/features/knowledge/canvas/page/import-word";
import { PhoneDocument } from "@/features/knowledge/canvas/page/phone-document";
import { caretPlace, type TextPlace } from "@/features/knowledge/canvas/phone-editing/text-place";
import { usePhoneEditing } from "@/features/knowledge/canvas/phone-editing/use-phone-editing";
import { templateContent } from "@/features/knowledge/canvas/page/template-content";
import type { RestoreTarget } from "@/features/knowledge/components/restore-version-dialog";
import {
  documentFileName,
  downloadKnowledgeDocument,
  hasDocument,
} from "@/features/knowledge/document";
import { autosaveContent } from "@/features/knowledge/editor/api";
import {
  DocumentOverlays,
  useDocumentOverlays,
} from "@/features/knowledge/editor/document-overlays";
import { useLeaving, VersionBanner } from "@/features/knowledge/editor/document-screen-parts";
import { useDocumentMenuActions } from "@/features/knowledge/editor/menu-actions";
import { contentMark, useDocumentSession } from "@/features/knowledge/editor/use-document-session";
import { WORD_EXTENSIONS } from "@/features/knowledge/editor/word-file";
import { usePatchKnowledge, type KnowledgeChanges } from "@/features/knowledge/mutations";
import { fetchLatestKnowledge, knowledgeDocumentRoute } from "@/features/knowledge/queries";
import {
  downloadKnowledgeVersion,
  downloadOriginalFile,
  useKnowledgeVersion,
} from "@/features/knowledge/versions";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { LoadingStatus } from "@/shared/async/skeletons";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";
import { saveBlob } from "@/shared/lib/download";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { canEdit } from "@/shared/lib/permissions";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const DocumentConflictDialog = lazyWithRetry(
  () => import("@/features/knowledge/components/document-conflict-dialog"),
);
const DocumentCommentsSheet = lazyWithRetry(
  () => import("@/features/knowledge/canvas/comments/document-comments-sheet"),
);

type Opened = {
  item: KnowledgeDetail;
  key: number;
  carried: { document: CanvasDocument; caret: TextPlace | null } | null;
};

export default function CanvasDocumentScreen({ item }: { item: KnowledgeDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { template, version: versionId, view, mode } = knowledgeDocumentRoute.useSearch();
  const narrow = useIsMobile();
  const editable = canEdit(item);
  const viewingVersion = versionId !== undefined;
  const [editing, setEditing] = useState(
    () =>
      editable && (mode === "edit" || (item.status === "draft" && (!narrow || !hasDocument(item)))),
  );
  const editingNow = editing && !viewingVersion;
  const [phoneLayout, setPhoneLayout] = useState(narrow);
  const phone = editingNow ? phoneLayout : narrow;
  const contentWanted = !phone || editingNow || view === "pages";
  const [opened, setOpened] = useState<Opened>({ item, key: 0, carried: null });
  const [versionBefore, setVersionBefore] = useState(versionId);
  const versionQuery = useKnowledgeVersion(item.id, versionId);
  const viewed = viewingVersion ? versionQuery.data : undefined;

  const edited = useRef(editingNow);
  const editingRef = useRef(editingNow);
  const editor = useRef<DocumentEditorHandle>(null);
  const wordFile = useRef<HTMLInputElement>(null);
  const [passages] = useState(() => new DocumentPassages());

  const session = useDocumentSession<CanvasDocument>(item, {
    read: () => {
      passages.settle();
      const now = () => {
        const content = editor.current?.stored() ?? opened.carried?.document;
        return content ? Promise.resolve(passages.clean(content)) : null;
      };
      if (document.visibilityState === "hidden") return now();
      const reading = editor.current?.storedInWorker();
      if (!reading) return now();
      return reading
        .then((content) => passages.clean(content))
        .catch((error: unknown) => now() ?? Promise.reject(error));
    },
    send: (target, content) =>
      autosaveContent(queryClient, target, content).catch((error: unknown) => {
        const movedOn = isConflictError(error) || isPreconditionRequiredError(error);
        throw movedOn && passages.isPlacing() ? new ContentMovedOnError() : error;
      }),
  });
  const { patch } = usePatchKnowledge();
  const overlays = useDocumentOverlays(() => editor.current?.focus());
  const { open, setRestoreTarget } = overlays;
  useRecordPageDocumentTitle(item.title, editingNow ? t`Edit` : t`Viewing`, t`Knowledge`);

  const reopen = (next: KnowledgeDetail) =>
    setOpened(({ key }) => ({ item: next, key: key + 1, carried: null }));
  const stopEditing = () => {
    reopen(session.latest());
    setEditing(false);
  };
  const phoneEditing = usePhoneEditing({ session, stop: stopEditing });

  const carryOver = () => {
    const instance = editor.current?.editor();
    if (!instance) return true;
    passages.settle();
    let content: CanvasDocument | null;
    try {
      content = editor.current?.stored() ?? null;
    } catch {
      return false;
    }
    if (!content) return true;
    const carried = { document: passages.clean(content), caret: caretPlace(instance) };
    setOpened((last) => ({ item: last.item, key: last.key + 1, carried }));
    if (session.hasUnsaved()) session.onDirtyChange(true);
    return true;
  };
  const changeLayout = useEffectEvent(() => {
    if (carryOver()) setPhoneLayout(narrow);
  });
  useEffect(() => {
    if (editingNow && narrow !== phoneLayout) queueMicrotask(() => changeLayout());
  }, [editingNow, narrow, phoneLayout]);

  const comments = useDocumentComments({
    item: session.latest(),
    session,
    passages,
    editing: editingNow,
    panelOpen: overlays.current === "comments",
    openPanel: () => open("comments"),
    reopen,
  });
  const { back, flushIfEditing, markLeft, dialog } = useLeaving({
    item,
    session,
    editingRef,
    edited,
    unsentComment: { waiting: comments.unsent, show: () => open("comments") },
  });
  useEffect(() => {
    if (phone && !editingNow) passages.attach(null);
  }, [phone, editingNow, passages]);
  const textInput = useRef<HTMLElement>(null);
  const returnToText = () => {
    textInput.current = editor.current?.textInput() ?? null;
  };
  const closeComments = () => {
    returnToText();
    overlays.close();
    comments.closed();
  };
  const showInText = (groupId: string) => {
    closeComments();
    requestAnimationFrame(() => {
      passages.goTo(groupId);
      editor.current?.focus();
    });
  };

  if (versionBefore !== versionId) {
    setVersionBefore(versionId);
    if (versionId === undefined) reopen(session.latest());
  }

  const stored = hasDocument(opened.item);
  const currentQuery = useCurrentContent(opened.item, stored && !viewingVersion && contentWanted);
  const versionContent = useVersionContent(item.id, versionId, contentWanted);
  const blank = useMemo(
    () => (stored ? null : templateContent(i18n, template ?? "blank")),
    [stored, i18n, template],
  );
  const shownItem = currentQuery.data?.item ?? opened.item;

  const { openedWith } = session;
  useEffect(() => {
    if (currentQuery.data) openedWith(currentQuery.data.item);
  }, [currentQuery.data, openedWith]);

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

  const latestItem = session.latest();
  const showError = (e: unknown) => showErrorToast(i18n, e);

  const apply = (changes: KnowledgeChanges) =>
    session.enqueue(() => patch(session.latest(), changes));

  const rename = async (title: string) => {
    try {
      await apply({ title });
      return true;
    } catch (e) {
      showError(e);
      return false;
    }
  };

  const downloadDocx = async () => {
    try {
      if (viewed) await downloadKnowledgeVersion(latestItem, viewed);
      else {
        await flushIfEditing();
        await downloadKnowledgeDocument(session.latest());
      }
    } catch (e) {
      showError(e);
    }
  };

  const wordImport = useWordImport({
    itemId: item.id,
    session,
    onImported: (imported) => {
      session.discard();
      session.openedWith(imported);
      reopen(imported);
    },
  });

  const askRestore = (target: RestoreTarget) => {
    setRestoreTarget({ id: target.id, number: target.number });
    void flushIfEditing().then(() => open("restore"));
  };

  const startEditing = async () => {
    try {
      const latest = await fetchLatestKnowledge(queryClient, item.id);
      if (contentMark(latest) !== contentMark(shownItem)) {
        session.openedWith(latest);
        reopen(latest);
      }
    } catch {}
    edited.current = true;
    setPhoneLayout(narrow);
    setEditing(true);
  };

  const canDownload = viewingVersion ? viewed !== undefined : hasDocument(latestItem);
  const shownVersion = latestItem.working_copy ? null : latestItem.document;
  const originalVersionId = viewed?.id ?? shownVersion?.version_id;
  const original = (viewed ?? shownVersion)?.conversion?.original;

  const pin = usePinDetailAction({
    itemType: "knowledge",
    itemId: item.id,
    divisionId: item.division_id,
  });
  const actions = useDocumentMenuActions({
    editable,
    editing: editingNow,
    canDownload,
    pin,
    on: {
      info: () => open("info"),
      comments: comments.showAll,
      history: () => void flushIfEditing().then(() => open("history")),
      name: () => open("name"),
      activity: () => open("activity"),
      docx: () => void downloadDocx(),
      original:
        original && originalVersionId
          ? () =>
              void downloadOriginalFile(latestItem, originalVersionId, original).catch(showError)
          : undefined,
      importWord: () => wordFile.current?.click(),
      remove: () => open("delete"),
    },
  });

  const reading = viewingVersion
    ? viewed?.reading
    : (contentWanted && !opened.carried ? shownItem : latestItem).reading;
  const banner = viewingVersion ? (
    <VersionBanner
      item={item}
      version={viewed}
      onRestore={editable && viewed ? () => askRestore(viewed) : undefined}
    />
  ) : null;

  const failedQuery = viewingVersion
    ? versionQuery.isError
      ? versionQuery
      : versionContent
    : currentQuery;
  const content = {
    key: `${versionId ?? "current"}:${opened.key}`,
    document: viewingVersion
      ? ((versionContent.data?.content as CanvasDocument | undefined) ?? null)
      : (opened.carried?.document ?? blank ?? currentQuery.data?.document ?? null),
    isNew: !viewingVersion && !stored && !opened.carried,
    mediaBase: mediaBaseOf(item.id, versionId),
    reading: reading ?? null,
    error: failedQuery.error,
    retry: () => void failedQuery.refetch(),
  };
  const onShare = editable && !viewingVersion ? () => open("share") : undefined;
  const openInApp = (path: string) => void router.navigate({ href: path });
  const importStep = wordImport.state?.step;
  const inert = importStep === "running" || importStep === "done" || comments.placing;
  const shared = {
    title: item.title,
    draft: item.status === "draft",
    content,
    actions,
    banner,
    onBack: () => void back(),
    onShare,
    onDownload: canDownload ? () => void downloadDocx() : undefined,
    openInApp,
  };

  return (
    <div
      data-slot="knowledge-editor"
      data-mode={editingNow ? "editing" : "viewing"}
      className="fixed inset-0 h-dvh overflow-hidden bg-background"
    >
      {phone ? (
        <PhoneDocument
          key={versionId ?? "current"}
          item={latestItem}
          {...shared}
          readingError={viewingVersion ? versionQuery.error : null}
          readingPending={viewingVersion && versionQuery.isPending}
          onRetryReading={() => void versionQuery.refetch()}
          onEdit={editable && !viewingVersion ? startEditing : undefined}
          editing={
            editingNow
              ? {
                  ref: editor,
                  caret: opened.carried?.caret ?? null,
                  inert,
                  saveState: session.state,
                  onChange: () => session.onDirtyChange(true),
                  onRename: rename,
                  onRetrySave: () => void session.flush(),
                  onEditor: comments.onEditor,
                  onFinish: phoneEditing.finish,
                  onStop: stopEditing,
                  save: phoneEditing.save,
                  carryOver,
                }
              : null
          }
        />
      ) : (
        <CommentToolContext value={comments.tool}>
          <DesktopDocument
            {...shared}
            ref={editor}
            editing={editingNow}
            caret={opened.carried?.caret ?? null}
            inert={inert}
            saveState={session.state}
            knowledgeId={item.id}
            onChange={() => session.onDirtyChange(true)}
            onRename={rename}
            onRetrySave={() => {
              editor.current?.focus();
              void session.flush();
            }}
            onEdit={editable && !viewingVersion ? () => void startEditing() : undefined}
            onReopen={() => reopen(session.latest())}
            onEditor={comments.onEditor}
            onPassage={comments.showUnder}
          />
        </CommentToolContext>
      )}
      {editingNow ? (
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
            if (file) {
              wordImport.choose(file, hasDocument(session.latest()) || session.hasUnsaved());
            }
          }}
        />
      ) : null}
      {importStep === "running" ? <LoadingStatus label={t`Importing…`} /> : null}
      {dialog}
      {phoneEditing.dialog}
      <WordImportDialogs
        state={wordImport.state}
        onConfirm={(file) => void wordImport.run(file)}
        finalFocus={textInput}
        onClose={() => {
          returnToText();
          wordImport.close();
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
            downloadLabel={t`Download unsaved text`}
            onDownload={() => {
              const mine = session.conflict?.content;
              if (!mine) return;
              saveBlob(
                new Blob([documentText(mine)], { type: "text/plain;charset=utf-8" }),
                documentFileName(latestItem.title, "txt"),
              );
            }}
            onOverwrite={() => void session.resolveConflict(true)}
          />
        ) : null}
        <DocumentOverlays
          overlays={overlays}
          item={latestItem}
          session={session}
          editable={editable}
          versionId={versionId}
          apply={apply}
          onAskRestore={askRestore}
          onRestored={() => {
            session.discard();
            reopen(session.latest());
          }}
          markLeft={markLeft}
        />
        {overlays.mounted.has("comments") ? (
          <DocumentCommentsSheet
            title={latestItem.title}
            comments={comments}
            open={overlays.current === "comments"}
            manageable={editable}
            finalFocus={textInput}
            onClose={closeComments}
            onCommented={showInText}
            onGoToText={phone ? undefined : showInText}
          />
        ) : null}
      </Suspense>
    </div>
  );
}
