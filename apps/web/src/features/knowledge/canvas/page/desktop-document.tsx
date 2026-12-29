import { useLingui } from "@lingui/react/macro";
import {
  Suspense,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import type { KnowledgeReading } from "@/api/generated/model/knowledgeReading";
import { Badge } from "@/components/ui/badge";
import { usePassageClicks } from "@/features/knowledge/canvas/comments/use-passage-clicks";
import {
  DocumentEditor,
  type DocumentEditorHandle,
} from "@/features/knowledge/canvas/document-editor";
import type {
  CanvasDocument,
  CanvasEditorInstance,
} from "@/features/knowledge/canvas/editor-library";
import { useDocumentLinks } from "@/features/knowledge/canvas/page/document-links";
import { useDraftWatermark } from "@/features/knowledge/canvas/page/draft-watermark";
import { firstParagraphAfterHeading } from "@/features/knowledge/canvas/page/template-content";
import { useAddPicture } from "@/features/knowledge/canvas/page/use-add-picture";
import { putCaret, type TextPlace } from "@/features/knowledge/canvas/phone-editing/text-place";
import { DocumentPageSkeleton } from "@/features/knowledge/components/document-skeleton";
import {
  BackButton,
  EditButton,
  SaveStatus,
  ShareButton,
  TitleInput,
  ViewingBadge,
} from "@/features/knowledge/editor/editor-top-bar";
import type { SaveState } from "@/features/knowledge/editor/use-document-session";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { lazyWithRetry } from "@/shared/lib/lazy";

const DocumentFallback = lazyWithRetry(
  () => import("@/features/knowledge/canvas/page/document-fallback"),
);
const TextAlternative = lazyWithRetry(() =>
  import("@/features/knowledge/components/knowledge-reading").then((m) => ({
    default: m.KnowledgeTextAlternative,
  })),
);

export type ShownContent = {
  key: string;
  document: CanvasDocument | null;
  isNew: boolean;
  mediaBase: string;
  reading: KnowledgeReading | null;
  error: unknown;
  retry: () => void;
};

export type DocumentScreenProps = {
  title: string;
  draft: boolean;
  content: ShownContent;
  actions: readonly DetailAction[];
  banner: ReactNode;
  onBack: () => void;
  onShare: (() => void) | undefined;
  onDownload: (() => void) | undefined;
  openInApp: (path: string) => void;
};

export function DesktopDocument({
  ref,
  title,
  draft,
  content,
  actions,
  banner,
  editing,
  caret,
  inert,
  saveState,
  knowledgeId,
  onBack,
  onShare,
  onDownload,
  openInApp,
  onChange,
  onRename,
  onRetrySave,
  onEdit,
  onReopen,
  onEditor,
  onPassage,
}: DocumentScreenProps & {
  ref: Ref<DocumentEditorHandle>;
  editing: boolean;
  caret: TextPlace | null;
  inert: boolean;
  saveState: SaveState;
  knowledgeId: string;
  onChange: () => void;
  onRename: (title: string) => Promise<boolean>;
  onRetrySave: () => void;
  onEdit: (() => void) | undefined;
  onReopen: () => void;
  onEditor: (editor: CanvasEditorInstance | null) => void;
  onPassage: (groupIds: readonly string[]) => void;
}) {
  const { t } = useLingui();
  const handle = useRef<DocumentEditorHandle>(null);
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ key: string; editor: CanvasEditorInstance } | null>(null);
  const [failure, setFailure] = useState<{ key: string; error: unknown } | null>(null);
  const failed = failure?.key === content.key ? failure.error : null;
  const editor = ready?.key === content.key ? ready.editor : null;
  const editingShown = editing && failed === null && content.error === null;

  useImperativeHandle(
    ref,
    () => ({
      editor: () => handle.current?.editor() ?? null,
      stored: () => handle.current?.stored() ?? null,
      storedInWorker: () => handle.current?.storedInWorker() ?? null,
      focus: () => handle.current?.focus(),
      textInput: () => handle.current?.textInput() ?? null,
    }),
    [],
  );
  useDraftWatermark(editor, draft);
  const placeCaret = useEffectEvent((open: CanvasEditorInstance) => {
    if (caret) return putCaret(open, caret);
    const start = content.isNew ? firstParagraphAfterHeading(open) : null;
    if (start === null) handle.current?.focus();
    else open.command.executeFocus({ range: { startIndex: start, endIndex: start } });
  });
  useEffect(() => {
    if (editor && editingShown) placeCaret(editor);
  }, [editor, editingShown]);
  useDocumentLinks({
    container,
    editor: () => handle.current?.editor() ?? null,
    editing: editingShown,
    openInApp,
  });

  usePassageClicks({
    container,
    editor: () => handle.current?.editor() ?? null,
    enabled: !editingShown,
    onPassage,
  });

  const addPicture = useAddPicture(knowledgeId);

  const leading = (
    <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
      <BackButton onBack={onBack} />
      {editingShown ? (
        <TitleInput key={title} title={title} onRename={onRename} />
      ) : (
        <h1
          title={title}
          className="min-w-0 flex-1 truncate px-2 font-heading text-base font-semibold"
        >
          {title}
        </h1>
      )}
      {draft ? <Badge variant="outline">{t`Draft`}</Badge> : null}
    </div>
  );
  const trailing = (
    <div className="flex shrink-0 items-center gap-1 sm:gap-2">
      {editingShown ? <SaveStatus state={saveState} onRetry={onRetrySave} /> : <ViewingBadge />}
      {onEdit && !editing && failed === null && !content.error ? (
        <EditButton onEdit={onEdit} />
      ) : null}
      {onShare ? <ShareButton onShare={onShare} /> : null}
    </div>
  );

  let instead: ReactNode = null;
  if (content.error || failed !== null) {
    const canShowReading = content.reading !== null || failed !== null;
    instead = canShowReading ? (
      <Suspense fallback={<DocumentPageSkeleton />}>
        <DocumentFallback
          failure={failed ?? content.error}
          reading={content.reading}
          onRetry={() => {
            setFailure(null);
            if (content.error) content.retry();
            else onReopen();
          }}
          onDownload={onDownload}
        />
      </Suspense>
    ) : (
      <ErrorState
        title={t`Document couldn’t be loaded`}
        error={content.error}
        onRetry={content.retry}
        className="h-full content-center"
      />
    );
  } else if (!content.document) {
    instead = (
      <>
        <DocumentPageSkeleton toolbar={editing} />
        <LoadingStatus />
      </>
    );
  }

  return (
    <div ref={container} inert={inert} className="flex h-full flex-col">
      {instead || !content.document ? (
        <>
          <header
            data-slot="editor-top-bar"
            data-mode={editingShown ? "editing" : "viewing"}
            className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3"
          >
            <div
              className={
                editingShown
                  ? "flex w-[clamp(10rem,26vw,24rem)] min-w-40 items-center gap-1"
                  : "flex min-w-0 flex-1 items-center gap-1"
              }
            >
              {leading}
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {trailing}
              <DetailOverflowMenu actions={actions} variant="ghost" />
            </div>
          </header>
          {banner}
          <main className="relative min-h-0 flex-1" aria-label={t`Document`}>
            {instead}
          </main>
        </>
      ) : (
        <>
          {!editing && content.reading && content.reading.blocks.length > 0 ? (
            <Suspense fallback={null}>
              <TextAlternative label={t`Document text`} blocks={content.reading.blocks} />
            </Suspense>
          ) : null}
          <DocumentEditor
            key={content.key}
            ref={handle}
            document={content.document}
            mediaBase={content.mediaBase}
            editing={editing}
            label={t`Document`}
            leading={leading}
            trailing={trailing}
            menuActions={actions}
            banner={banner}
            onReady={(next) => {
              setReady({ key: content.key, editor: next });
              onEditor(next);
            }}
            onFailed={(error) => {
              setFailure({ key: content.key, error });
              onEditor(null);
            }}
            onChange={() => {
              if (editing) onChange();
            }}
            addPicture={addPicture}
          />
        </>
      )}
    </div>
  );
}
