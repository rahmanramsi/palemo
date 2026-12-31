import type { Editor } from "@tiptap/core";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { LockKeyholeIcon, UsersIcon } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";

import { isNotFoundError } from "@/api/client";
import { problemMessage } from "@/api/problem-messages";
import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-manager";
import { KnowledgeNotFound } from "@/features/knowledge/components/knowledge-not-found";
import { documentFileName, downloadKnowledgeDocument } from "@/features/knowledge/document";
import { DeleteCommentDialog } from "@/features/knowledge/document/comments/delete-comment-dialog";
import { MarginComments } from "@/features/knowledge/document/comments/margin-comments";
import { MARGIN_ROOM_PX } from "@/features/knowledge/document/comments/margin-layout";
import { useCommentWriting } from "@/features/knowledge/document/comments/use-comment-writing";
import { useDocumentComments } from "@/features/knowledge/document/comments/use-document-comments";
import { ConflictDialog } from "@/features/knowledge/document/conflict-dialog";
import {
  mediaBaseOf,
  useOpenedContent,
  useVersionContent,
} from "@/features/knowledge/document/document-content";
import {
  DocumentDialogs,
  useDocumentDialogs,
} from "@/features/knowledge/document/document-dialogs";
import { DocumentMenu } from "@/features/knowledge/document/document-menu";
import { DocumentPageText } from "@/features/knowledge/document/document-page-text";
import { DocumentPanels } from "@/features/knowledge/document/document-panels";
import { TextSkeleton } from "@/features/knowledge/document/document-skeleton";
import {
  commentIds,
  FindBar,
  goToComment,
  onCommentClick,
  PhoneTools,
  setHiddenComments,
  useOutline,
} from "@/features/knowledge/document/editor";
import type { DocumentEditorHandle } from "@/features/knowledge/document/editor/types";
import WordImportDialogs, { useWordImport } from "@/features/knowledge/document/import-word";
import { isEmptyDraft, useEditorClosing, useLeaving } from "@/features/knowledge/document/leaving";
import { OutlineToggle } from "@/features/knowledge/document/outline-toggle";
import type { PanelName } from "@/features/knowledge/document/panels/side-panel";
import {
  PhoneEditingHeader,
  PhoneReadingHeader,
  type Drawer,
} from "@/features/knowledge/document/phone/phone-header";
import { storePicture } from "@/features/knowledge/document/picture-upload";
import { SaveAnnouncer, saveStatusOf } from "@/features/knowledge/document/save-state";
import { Starters } from "@/features/knowledge/document/starters";
import {
  templateDocument,
  templateKind,
  type DocumentTemplate,
} from "@/features/knowledge/document/templates";
import { ReadTitle, TitleField } from "@/features/knowledge/document/title-field";
import { cleanTitle, isUntitled } from "@/features/knowledge/document/title-text";
import { ToolbarRow } from "@/features/knowledge/document/toolbar-row";
import { useDocumentWork } from "@/features/knowledge/document/use-document-work";
import { useRoom } from "@/features/knowledge/document/use-room";
import { VersionBar } from "@/features/knowledge/document/version-bar";
import { ACTION_WAIT_MS, LEAVE_WAIT_MS } from "@/features/knowledge/document/waiting-pictures";
import { useWideView } from "@/features/knowledge/document/wide-view";
import { titleOfFile, WORD_EXTENSIONS } from "@/features/knowledge/document/word-file";
import {
  downloadKnowledgeVersion,
  downloadOriginalFile,
  useKnowledgeVersion,
} from "@/features/knowledge/versions";
import { showErrorToast } from "@/shared/async/action-error-toast";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { saveBlob } from "@/shared/lib/download";
import { cn } from "@/shared/lib/utils";
import { usePhoneReader } from "@/shared/list-reader/use-phone-reader";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { TASK_TITLE_MAX } from "@/shared/tasks/schema";

const DONE_ATTEMPTS = 3;
const TOAST_WITH_DOWNLOAD_MS = 20_000;
const CURRENT = "now";

export default function DocumentScreen({
  item,
  versionId,
  gone,
  crumbs,
}: {
  item: KnowledgeDetail;
  versionId: string | undefined;
  gone: boolean;
  crumbs: readonly DetailCrumb[];
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const phone = useIsMobile();
  const { id } = item;
  const showsCurrent = versionId === undefined;
  const view = versionId ?? CURRENT;

  const root = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const titleField = useRef<HTMLTextAreaElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const wordInput = useRef<HTMLInputElement>(null);
  const handle = useRef<DocumentEditorHandle>(null);
  const placing = useRef(false);
  const tidy = useRef<() => void>(() => {});
  const panelOpener = useRef<Element | null>(null);

  const [ready, setReady] = useState<{ view: string; editor: Editor } | null>(null);
  const editor = ready?.view === view ? ready.editor : null;
  const [startsEmpty] = useState(() => isEmptyDraft(item));
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [finding, setFinding] = useState(false);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [phoneEditing, setPhoneEditing] = useState(startsEmpty);
  const [wasPhone, setWasPhone] = useState(phone);
  const [conflictPutOff, setConflictPutOff] = useState<unknown>(null);
  const [wide, setWide] = useWideView(id);

  const opened = useOpenedContent(id, showsCurrent);
  const version = useKnowledgeVersion(id, versionId);
  const versionContent = useVersionContent(id, versionId);

  const work = useDocumentWork({ item, showsCurrent, handle, placing, tidy });
  const { session, title } = work;
  const closing = useEditorClosing(id, session);
  const status = saveStatusOf(session.state, title.state);
  if (phone !== wasPhone) {
    setWasPhone(phone);
    setDrawer(null);
    if (phone) setPhoneEditing(startsEmpty || status === "saving" || status === "failed");
  }

  const dialogs = useDocumentDialogs(() => menuButton.current?.focus({ preventScroll: true }));
  const picturesReady = async () => {
    if ((await work.pictures(ACTION_WAIT_MS)) !== "waiting") return true;
    toast.add({ type: "error", title: t`Picture still uploading` });
    return false;
  };
  const titleFromFile = (file: File) => {
    const name = cleanTitle(titleOfFile(file.name));
    return name && isUntitled(session.latest().title) && !title.hasUnsaved() ? name : null;
  };
  const wordImport = useWordImport({
    session,
    picturesReady,
    titleFor: (file) => titleFromFile(file) ?? title.shown,
    onImported: async (_, file) => {
      closing.markEdited();
      const name = titleFromFile(file);
      if (name) title.change(name);
      await work.loadLatest();
    },
  });
  const importing = wordImport.state?.step === "running";
  const manages = item.can_edit && showsCurrent && !gone;
  const editing = manages && (!phone || phoneEditing);
  const editable = editing && !importing;
  const typeable = editable && !work.locked;
  const commentable = item.permissions?.can_comment ?? item.can_edit;
  const canStartComment = commentable && showsCurrent && !gone && !importing && !work.locked;

  const room = useRoom(area, panel !== null);
  const marginFits = showsCurrent && !phone && !wide && room >= MARGIN_ROOM_PX;
  const comments = useDocumentComments({
    item,
    editor: showsCurrent ? editor : null,
    editable: item.can_edit,
    typing: typeable,
    panelOpen: panel === "comments",
    session,
    placingRef: placing,
    loadLatest: work.loadLatest,
  });
  const writing = useCommentWriting(comments);
  useLayoutEffect(() => {
    tidy.current = comments.tidyMarks;
  });
  const outline = useOutline(editor);
  usePhoneReader(root, root, phone);

  const openPanel = (next: PanelName) => {
    if (panel === null) panelOpener.current = document.activeElement;
    setOutlineOpen(false);
    setDrawer(null);
    setPanel(next);
  };
  const closePanel = () => {
    setPanel(null);
    if (panel === "comments" && comments.draft && comments.draft.text.trim() === "")
      comments.dropDraft();
    const opener = panelOpener.current;
    const target =
      opener instanceof HTMLElement && opener.isConnected && opener !== document.body
        ? opener
        : menuButton.current;
    target?.focus({ preventScroll: true });
  };
  const togglePanel = (next: PanelName) => (panel === next ? closePanel() : openPanel(next));

  const saveFailure = session.conflict
    ? t`This document was changed by someone else`
    : session.state.kind === "failed"
      ? i18n._(problemMessage(session.state.error))
      : null;
  const leaving = useLeaving({
    flush: work.flush,
    finish: () => work.finish(LEAVE_WAIT_MS),
    hasUnsaved: work.hasUnsaved,
    discard: work.discard,
    discardIfEmpty: closing.discardIfEmpty,
    unsentComment: writing.unsent,
    showComment: () => openPanel("comments"),
    failure: saveFailure,
    onDownload: () => downloadText(),
  });

  const clickedMark = useEffectEvent((commentId: string) => {
    comments.show(commentId);
    const thread = comments.threads?.find(({ comment }) => comment.group_id === commentId);
    if (!marginFits || thread?.comment.resolved) openPanel("comments");
  });
  useEffect(() => {
    if (editor && showsCurrent) return onCommentClick(editor, clickedMark);
  }, [editor, showsCurrent]);

  useEffect(() => {
    if (!startsEmpty) return;
    const field = () => titleField.current;
    field()?.focus({ preventScroll: true });
    return claimNavigationFocus(field);
  }, [startsEmpty]);

  const textTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const top = box.getBoundingClientRect().top;
    if (phone && textTop.current !== null && box.scrollTop > 0)
      box.scrollTop += top - textTop.current;
    textTop.current = phone ? top : null;
  }, [phone, editing]);

  const showError = (error: unknown) => showErrorToast(i18n, error);
  const saveText = (text: string) =>
    saveBlob(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      documentFileName(title.shown, "txt"),
    );
  const downloadText = () => saveText(`${title.shown}\n\n${handle.current?.text() ?? ""}`);
  const download = async () => {
    try {
      if (versionId !== undefined) {
        if (version.data) await downloadKnowledgeVersion(item, version.data);
        return;
      }
      if (!(await picturesReady())) return;
      await session.flushOrThrow();
      await downloadKnowledgeDocument(item);
    } catch (error) {
      showError(error);
    }
  };
  const shownDocument = versionId === undefined ? item.document : version.data;
  const original = shownDocument?.conversion?.original;
  const originalVersionId = versionId ?? item.document?.version_id;

  const retry = async () => {
    setConflictPutOff(null);
    if (session.conflict || (await work.flush())) return;
    const failure = session.failure();
    if (failure) showError(failure);
  };
  const keepMine = async () => {
    if (!(await session.keepMine())) return;
    toast.add({
      type: "success",
      title: t`Both versions kept`,
      timeout: TOAST_WITH_DOWNLOAD_MS,
      actionProps: { children: t`Version history`, onClick: () => openPanel("history") },
    });
  };
  const useLatest = async () => {
    const text = `${title.shown}\n\n${handle.current?.text() ?? ""}`;
    try {
      await work.loadLatest();
    } catch (error) {
      showError(error);
      return;
    }
    toast.add({
      title: t`Latest version loaded`,
      timeout: TOAST_WITH_DOWNLOAD_MS,
      actionProps: { children: t`Download unsaved text`, onClick: () => saveText(text) },
    });
  };
  const done = async () => {
    if (!(await picturesReady())) return;
    for (let attempt = 0; attempt < DONE_ATTEMPTS; attempt++) {
      if (!(await work.flush())) break;
      if (work.hasUnsaved()) continue;
      setDrawer(null);
      setPhoneEditing(false);
      if (!isEmptyDraft(session.latest())) void closing.close();
      return;
    }
  };

  const startFrom = async (template: DocumentTemplate) => {
    handle.current?.setContent(templateDocument(i18n, template));
    const first = editor?.state.doc.firstChild;
    if (editor && first) editor.commands.focus(first.nodeSize + 1);
    try {
      await work.apply({ kind: templateKind[template] });
    } catch (error) {
      showError(error);
    }
  };
  const chooseWordFile = (file: File) =>
    wordImport.choose(file, handle.current?.text().trim() !== "");

  const startComment = () => {
    if (comments.begin() && !marginFits) openPanel("comments");
  };
  const restored = async () => {
    closing.markEdited();
    await work.loadLatest().catch(showError);
    if (versionId !== undefined)
      await navigate({ to: "/knowledge/$id", params: { id }, search: {}, replace: true });
  };

  const draftBadge = item.status === "draft" ? <Badge variant="outline">{t`Draft`}</Badge> : null;
  const menu = (
    <DocumentMenu
      ref={menuButton}
      item={item}
      phone={phone}
      editing={editable}
      hasOutline={outline.headings.length > 2}
      openComments={comments.openCount}
      wide={wide}
      onWide={setWide}
      onPanel={openPanel}
      onDialog={dialogs.open}
      onImport={() => wordInput.current?.click()}
      onDownload={() => void download()}
      onDownloadOriginal={
        original && originalVersionId
          ? () => void downloadOriginalFile(item, originalVersionId, original).catch(showError)
          : undefined
      }
      onDownloadText={status === "failed" ? downloadText : undefined}
    />
  );
  const field = (
    <TitleField
      ref={titleField}
      title={{
        ...title,
        change: (text) => {
          closing.markEdited();
          title.change(text);
        },
      }}
      phone={phone}
      readOnly={!typeable}
      onContinue={() => handle.current?.focus("start")}
    />
  );
  const content = showsCurrent ? opened.data?.document : versionContent.data;
  const failure = showsCurrent ? opened : versionContent;
  const failed = !content && failure.error;

  return (
    <PageFrame
      title={title.shown}
      {...(phone ? { heading: "content" as const } : {})}
      documentTitle={t`${title.shown} – Knowledge`}
      crumbs={crumbs}
      leading={draftBadge}
      body="fill"
      actions={
        phone ? null : (
          <>
            {manages ? (
              <Button
                type="button"
                className="pointer-coarse:h-11"
                onClick={() => dialogs.open("share")}
              >
                {item.status === "draft" ? (
                  <LockKeyholeIcon aria-hidden="true" data-icon="inline-start" />
                ) : (
                  <UsersIcon aria-hidden="true" data-icon="inline-start" />
                )}
                {item.status === "draft" ? t`Publish` : t`Share`}
              </Button>
            ) : null}
            {menu}
          </>
        )
      }
    >
      <div
        ref={root}
        data-slot="document-screen"
        className={cn(
          "@container flex min-h-0 flex-1 flex-col bg-background",
          phone && "fixed inset-x-0 top-0 z-40 h-dvh",
        )}
      >
        {phone ? (
          editing ? (
            <PhoneEditingHeader
              editor={work.locked ? null : editor}
              heading={title.shown}
              titleField={field}
              draft={item.status === "draft"}
              drawer={drawer}
              status={status}
              onDone={() => void done()}
              onDrawer={(next) => setDrawer(drawer === next ? null : next)}
              onRetry={() => void retry()}
              menu={menu}
            />
          ) : (
            <PhoneReadingHeader
              title={title.shown}
              draft={item.status === "draft"}
              crumb={showsCurrent ? crumbs.at(-1) : undefined}
              onEdit={manages ? () => setPhoneEditing(true) : undefined}
              menu={menu}
            />
          )
        ) : showsCurrent ? (
          <ToolbarRow
            editor={editor}
            editable={editable}
            locked={work.locked}
            panel={panel}
            finding={finding}
            openComments={comments.openCount}
            status={status}
            savedAt={item.updated_at}
            onPanel={togglePanel}
            onFind={() => setFinding(!finding)}
            onRetry={() => void retry()}
          />
        ) : null}
        {showsCurrent ? null : (
          <VersionBar
            id={id}
            version={version.data}
            current={version.data?.is_current === true && item.working_copy === null}
            onRestore={
              item.can_edit && version.data
                ? () => dialogs.askRestore({ id: version.data.id, number: version.data.number })
                : undefined
            }
          />
        )}
        <div key="text" className="relative flex min-h-0 flex-1">
          <div ref={area} className="@container relative flex min-w-0 flex-1">
            {!phone && outline.headings.length > 0 ? (
              <OutlineToggle outline={outline} open={outlineOpen} onOpenChange={setOutlineOpen} />
            ) : null}
            <div
              ref={scroller}
              role="region"
              aria-label={t`Document`}
              tabIndex={-1}
              data-slot="document-scroller"
              className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain outline-none [scroll-padding-block:24px]"
            >
              <div
                className={cn(
                  "mx-auto flex min-h-full w-full flex-col",
                  phone ? "px-4 pt-4 pb-24" : "px-14 pt-10 pb-32",
                  !phone && (wide ? "max-w-320" : "max-w-184"),
                )}
              >
                {phone ? null : manages ? field : <ReadTitle title={title.shown} />}
                {content ? (
                  <DocumentPageText
                    key={view}
                    handle={handle}
                    editor={editor}
                    phone={phone}
                    documentId={id}
                    content={content}
                    editable={typeable}
                    mediaBase={mediaBaseOf(id, versionId)}
                    label={title.shown}
                    uploadPicture={(file) => storePicture(id, file)}
                    onChange={() => {
                      closing.markEdited();
                      session.onDirtyChange(true);
                    }}
                    onReady={(next) => {
                      if (versionId === undefined) {
                        if (opened.data) session.openedWith(opened.data.item);
                      } else setHiddenComments(next, commentIds(next));
                      setReady({ view, editor: next });
                    }}
                    onOpenLink={(path) => router.history.push(path)}
                    onLeaveUp={() => titleField.current?.focus()}
                    onComment={canStartComment ? startComment : undefined}
                    onCreateTask={(text) =>
                      dialogs.createTask(
                        [...text.replace(/\s+/gu, " ").trim()].slice(0, TASK_TITLE_MAX).join(""),
                      )
                    }
                    starters={
                      editor && editable && startsEmpty && item.document === null ? (
                        <Starters
                          editor={editor}
                          onTemplate={(template) => void startFrom(template)}
                          onImport={() => wordInput.current?.click()}
                        />
                      ) : null
                    }
                    margin={
                      editor && marginFits && panel === null ? (
                        <MarginComments
                          editor={editor}
                          room={room}
                          comments={comments}
                          writing={writing}
                          canReply={commentable}
                        />
                      ) : null
                    }
                  />
                ) : failed ? (
                  <ErrorState
                    title={
                      isNotFoundError(failed)
                        ? t`Version not available`
                        : t`Document couldn’t be loaded`
                    }
                    error={failed}
                    onRetry={() => void failure.refetch()}
                  />
                ) : (
                  <TextSkeleton />
                )}
              </div>
            </div>
            {finding && editor && !phone ? (
              <FindBar editor={editor} onClose={() => setFinding(false)} />
            ) : null}
          </div>
          <DocumentPanels
            item={item}
            panel={panel}
            phone={phone}
            versionId={versionId}
            showsCurrent={showsCurrent}
            canReply={commentable}
            comments={comments}
            writing={writing}
            outline={outline}
            onPanel={openPanel}
            onClose={closePanel}
            onEditDetails={item.can_edit ? () => dialogs.open("details") : undefined}
            onRestore={dialogs.askRestore}
            onGoToText={(commentId) => {
              if (phone) setPanel(null);
              comments.show(commentId);
              if (editor) requestAnimationFrame(() => goToComment(editor, commentId));
            }}
            onDraftDone={(added) => {
              if (marginFits || (added === null && phone)) setPanel(null);
            }}
          />
        </div>
        {phone && editable && editor && drawer ? (
          <section
            inert={work.locked}
            className="max-h-[50%] shrink-0 overflow-y-auto overscroll-contain border-t bg-card pb-[max(12px,env(safe-area-inset-bottom))]"
          >
            <PhoneTools
              key={drawer}
              editor={editor}
              kind={drawer}
              onClose={() => setDrawer(null)}
            />
          </section>
        ) : null}
        <SaveAnnouncer status={status} />
        {gone ? (
          <div className="absolute inset-0 z-30 grid content-start justify-items-center gap-3 overflow-y-auto bg-background p-4">
            <KnowledgeNotFound />
            {status === "saving" || status === "failed" ? (
              <Button type="button" variant="outline" onClick={downloadText}>
                {t`Download unsaved text`}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <input
        ref={wordInput}
        type="file"
        hidden
        accept={WORD_EXTENSIONS.join(",")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) chooseWordFile(file);
        }}
      />
      <WordImportDialogs
        state={wordImport.state}
        finalFocus={menuButton}
        onConfirm={(file) => void wordImport.run(file)}
        onClose={wordImport.close}
      />
      <DocumentDialogs
        dialogs={dialogs}
        item={item}
        session={session}
        apply={work.apply}
        picturesReady={picturesReady}
        onRestored={() => void restored()}
        onDeleting={() => {
          work.discard();
          leaving.markLeft();
        }}
        onDeleted={closing.forget}
      />
      <DeleteCommentDialog comments={comments} writing={writing} />
      <ConflictDialog
        open={session.conflict !== null && session.conflict !== conflictPutOff && !gone}
        onClose={() => setConflictPutOff(session.conflict)}
        onKeepMine={keepMine}
        onUseLatest={useLatest}
        onDownload={downloadText}
      />
      {leaving.dialog}
    </PageFrame>
  );
}
