import { useLingui } from "@lingui/react/macro";
import {
  DownloadIcon,
  FileTextIcon,
  ListIcon,
  PlusIcon,
  Redo2Icon,
  Share2Icon,
  Undo2Icon,
} from "lucide-react";
import {
  Suspense,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CanvasDocumentView, type CanvasHandle } from "@/features/knowledge/canvas/canvas-document";
import type { DocumentEditorHandle } from "@/features/knowledge/canvas/document-editor";
import { toStored } from "@/features/knowledge/canvas/document-model";
import { DEFAULT_DOCUMENT_FONT } from "@/features/knowledge/canvas/document-fonts";
import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import { SCROLLER_ID } from "@/features/knowledge/canvas/editor-options";
import { MENU_ITEMS_LEFT_OUT } from "@/features/knowledge/canvas/editor-texts";
import {
  createEditorStore,
  EditorContext,
  initialState,
  useStoreValue,
  type EditorTools,
} from "@/features/knowledge/canvas/editor-state";
import type { ShownContent } from "@/features/knowledge/canvas/page/desktop-document";
import { documentText } from "@/features/knowledge/canvas/page/document-text";
import { useDocumentLinks } from "@/features/knowledge/canvas/page/document-links";
import { firstParagraphAfterHeading } from "@/features/knowledge/canvas/page/template-content";
import { useAddPicture } from "@/features/knowledge/canvas/page/use-add-picture";
import { FormatDrawer } from "@/features/knowledge/canvas/phone-editing/format-drawer";
import { InsertDrawer } from "@/features/knowledge/canvas/phone-editing/insert-drawer";
import { controlKeyboard, type Keyboard } from "@/features/knowledge/canvas/phone-editing/keyboard";
import {
  fitPaper,
  isShown,
  readingPositionIn,
  showCaretLine,
  showPlace,
  showReadingPosition,
  topPlace,
} from "@/features/knowledge/canvas/phone-editing/narrow-layout";
import { NarrowView } from "@/features/knowledge/canvas/phone-editing/narrow-view";
import { followEditor, phoneTools } from "@/features/knowledge/canvas/phone-editing/phone-tools";
import { putCaret, type TextPlace } from "@/features/knowledge/canvas/phone-editing/text-place";
import { selectByTouch } from "@/features/knowledge/canvas/phone-editing/touch-selection";
import { useVisibleScreen } from "@/features/knowledge/canvas/phone-editing/use-visible-screen";
import { partOfEditor } from "@/features/knowledge/canvas/toolbar";
import { DocumentPageSkeleton } from "@/features/knowledge/components/document-skeleton";
import { documentOutline, headingAnchor } from "@/features/knowledge/components/knowledge-reading";
import { documentFileName } from "@/features/knowledge/document";
import { SaveStatus, TitleInput } from "@/features/knowledge/editor/editor-top-bar";
import type { SaveState } from "@/features/knowledge/editor/use-document-session";
import { ContentsSheet } from "@/features/knowledge/phone/contents-sheet";
import { DraftMark, HEADINGS_FOR_CONTENTS } from "@/features/knowledge/phone/phone-reading-screen";
import { PhoneMenu } from "@/features/knowledge/phone/phone-menu";
import type { ReadingPosition } from "@/features/knowledge/phone/reading-position";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { saveBlob } from "@/shared/lib/download";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const DocumentFallback = lazyWithRetry(
  () => import("@/features/knowledge/canvas/page/document-fallback"),
);

const LAYOUT_SETTLES_MS = 2500;
const COLUMNS_SETTLE_MS = 200;
const HIGHEST_DRAWER = 0.5;
const A4 = { width: 794, height: 1123 };
const IN_DRAWERS = [
  "imageTextWrap",
  "tableInsertRowCol",
  "tableDeleteRowCol",
  "tableMergeCell",
  "tableCancelMergeCell",
  "tableVerticalAlign",
];

type Opened = {
  editor: CanvasEditorInstance;
  tools: EditorTools;
  keyboard: Keyboard;
  scroller: HTMLElement;
  input: HTMLTextAreaElement;
};

export type PhoneEditingProps = {
  ref?: Ref<DocumentEditorHandle>;
  item: KnowledgeDetail;
  start: ReadingPosition | null;
  caret: TextPlace | null;
  title: string;
  draft: boolean;
  content: ShownContent;
  actions: readonly DetailAction[];
  inert: boolean;
  saveState: SaveState;
  onChange: () => void;
  onRename: (title: string) => Promise<boolean>;
  onRetrySave: () => void;
  onEditor: (editor: CanvasEditorInstance | null) => void;
  onFinish: () => Promise<KnowledgeDetail | null>;
  onDone: (at: ReadingPosition | null) => void;
  onPageView: (at: ReadingPosition | null) => void;
  onShare: (() => void) | undefined;
  onDownload: (() => void) | undefined;
  openInApp: (path: string) => void;
};

function BarButton({
  label,
  className,
  ...props
}: { label: string } & Omit<React.ComponentProps<typeof Button>, "aria-label">) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      focusableWhenDisabled
      onMouseDown={(event) => event.preventDefault()}
      className={cn("size-11 shrink-0 aria-disabled:opacity-50", className)}
      {...props}
    />
  );
}

export default function PhoneEditingScreen({
  ref,
  item,
  start,
  caret,
  title,
  draft,
  content,
  actions,
  inert,
  saveState,
  onChange,
  onRename,
  onRetrySave,
  onEditor,
  onFinish,
  onDone,
  onPageView,
  onShare,
  onDownload,
  openInApp,
}: PhoneEditingProps) {
  const { t } = useLingui();
  const screen = useVisibleScreen();
  const bar = useRef<HTMLElement>(null);
  const container = useRef<HTMLElement>(null);
  const canvas = useRef<CanvasHandle>(null);
  const formatButton = useRef<HTMLButtonElement>(null);
  const insertButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const placing = useRef(true);
  const typedBefore = useRef(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [drawer, setDrawer] = useState<"format" | "insert" | null>(null);
  const [drawerHeight, setDrawerHeight] = useState(0);
  const [contentsOpen, setContentsOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [store] = useState(() =>
    createEditorStore(
      initialState(
        { ...A4, paperDirection: "vertical", margins: [0, 0, 0, 0] },
        DEFAULT_DOCUMENT_FONT,
        16,
      ),
    ),
  );
  const canUndo = useStoreValue(store, (state) => state.undo);
  const canRedo = useStoreValue(store, (state) => state.redo);
  const addPicture = useAddPicture(item.id);
  const { document: source, mediaBase } = content;
  const view = useMemo(
    () => (source && width !== null ? new NarrowView(source, width) : null),
    [source, width],
  );
  const blocks = item.reading?.blocks ?? [];

  const openEditor = () => canvas.current?.editor() ?? null;
  useImperativeHandle(
    ref,
    () => ({
      editor: openEditor,
      stored: () => {
        const command = openEditor()?.command;
        return command && view && source
          ? view.stored(toStored(command.getValue(), source.options))
          : null;
      },
      storedInWorker: () => {
        const command = openEditor()?.command;
        if (!command || !view || !source) return null;
        return command
          .getValueAsync()
          .then((value) => view.stored(toStored(value, source.options)));
      },
      focus: () => undefined,
      textInput: () => null,
    }),
    [view, source],
  );

  useDocumentLinks({ container, editor: openEditor, editing: true, openInApp });

  const changed = useEffectEvent(onChange);
  const closed = useEffectEvent(() => onEditor(null));
  useEffect(() => () => closed(), []);

  const placeStart = useEffectEvent((isLast: boolean) => {
    if (!placing.current || !opened) return;
    const { editor, keyboard, scroller } = opened;
    const reached = start ? showReadingPosition(editor, scroller, blocks, start) : true;
    if (!reached && !isLast) return;
    placing.current = false;
    if (!start && caret) showPlace(editor, scroller, caret);
    const first = content.isNew && !caret ? firstParagraphAfterHeading(editor) : null;
    const kept = caret && (!start || isShown(editor, scroller, caret)) ? caret : null;
    const place = first === null ? (kept ?? topPlace(editor, scroller)) : { at: first, end: first };
    if (place) putCaret(editor, place);
    if (content.isNew && !caret && !start) keyboard.open();
  });
  const isDrawerOpen = useEffectEvent(() => drawer !== null);

  useEffect(() => {
    if (!opened || !view) return;
    const { editor, keyboard, scroller, tools } = opened;
    let settling: ReturnType<typeof setTimeout> | undefined;
    const fit = () => {
      keyboard.keepAsItIs();
      fitPaper(editor, scroller, view);
    };
    followEditor(editor, tools.store, () => {
      changed();
      clearTimeout(settling);
      settling = setTimeout(fit, COLUMNS_SETTLE_MS);
    });
    editor.eventBus.on("pageSizeChange", () => requestAnimationFrame(() => placeStart(false)));
    const frame = requestAnimationFrame(() => placeStart(false));
    const last = setTimeout(() => placeStart(true), LAYOUT_SETTLES_MS);
    const stopTouch = selectByTouch(scroller, editor, {
      onPress: () => {
        placing.current = false;
        keyboard.allow();
      },
      onSelect: keyboard.keepAsItIs,
    });
    let height = scroller.clientHeight;
    const observer = new ResizeObserver(() => {
      const isShorter = scroller.clientHeight < height;
      height = scroller.clientHeight;
      fit();
      if (isShorter && (keyboard.isOpen() || isDrawerOpen())) showCaretLine(editor, scroller);
    });
    observer.observe(scroller);
    return () => {
      clearTimeout(settling);
      clearTimeout(last);
      cancelAnimationFrame(frame);
      stopTouch();
      observer.disconnect();
    };
  }, [opened, view]);

  const ready = (editor: CanvasEditorInstance) => {
    const scroller = document.getElementById(SCROLLER_ID);
    const input = container.current?.querySelector<HTMLTextAreaElement>(".ce-inputarea");
    if (!scroller || !input || !view) return;
    const keyboard = controlKeyboard(editor, input);
    const tools = phoneTools({ editor, store, view, mediaBase, scroller, keyboard, addPicture });
    scroller.focus({ preventScroll: true });
    setOpened({ editor, tools, keyboard, scroller, input });
    onEditor(editor);
  };

  const showDrawer = (next: "format" | "insert") => {
    if (!opened) return;
    if (drawer === null) typedBefore.current = opened.keyboard.isOpen();
    opened.keyboard.close();
    setDrawer(drawer === next ? null : next);
  };
  const closeDrawer = () => setDrawer(null);
  const focusAfter = (button: HTMLElement | null) => {
    if (drawer !== null) return false;
    if (!typedBefore.current || !opened) return button ?? false;
    opened.keyboard.allow();
    return opened.input;
  };

  const settle = () => {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    closeDrawer();
    opened?.editor.draw.flushTypingBatch();
    opened?.keyboard.close();
  };
  const positionIn = (saved: KnowledgeDetail) =>
    opened ? readingPositionIn(opened.editor, opened.scroller, saved.reading?.blocks ?? []) : start;
  const finish = async () => {
    if (finishing) return;
    settle();
    setFinishing(true);
    const saved = await onFinish();
    if (saved) onDone(positionIn(saved));
    else setFinishing(false);
  };

  const outline = documentOutline(blocks);
  const goToHeading = (id: string) => {
    setContentsOpen(false);
    if (!opened) return;
    const block = blocks.findIndex((_, index) => headingAnchor(index) === id);
    const { editor, scroller } = opened;
    showReadingPosition(editor, scroller, blocks, { block, row: null, offset: 0 });
    const place = topPlace(editor, scroller);
    opened.keyboard.keepAsItIs();
    if (place) putCaret(editor, place);
  };
  const downloadText = () => {
    if (!opened || !source) return;
    const text = documentText(toStored(opened.editor.command.getValue(), source.options));
    saveBlob(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
      documentFileName(title, "txt"),
    );
  };
  const menu: DetailAction[] = [
    ...(outline.length >= HEADINGS_FOR_CONTENTS && opened
      ? [
          {
            id: "contents",
            label: t`Contents`,
            icon: ListIcon,
            onSelect: () => {
              settle();
              setContentsOpen(true);
            },
          },
        ]
      : []),
    ...(opened
      ? [
          {
            id: "page-view",
            label: t`Page view`,
            icon: FileTextIcon,
            onSelect: () => {
              settle();
              onPageView(positionIn(item));
            },
          },
        ]
      : []),
    ...(saveState.kind === "failed" && opened
      ? [
          {
            id: "own-text",
            label: t`Download unsaved text`,
            icon: DownloadIcon,
            onSelect: downloadText,
          },
        ]
      : []),
    ...(onShare ? [{ id: "share", label: t`Share`, icon: Share2Icon, onSelect: onShare }] : []),
    ...actions,
  ];

  let body: ReactNode;
  if (failure !== null || (content.error && content.reading)) {
    body = (
      <Suspense fallback={<DocumentPageSkeleton />}>
        <DocumentFallback
          failure={failure ?? content.error}
          reading={content.reading}
          onRetry={() => {
            setFailure(null);
            if (content.error) content.retry();
          }}
          onDownload={onDownload}
        />
      </Suspense>
    );
  } else if (content.error) {
    body = (
      <ErrorState
        title={t`Document couldn’t be loaded`}
        error={content.error}
        onRetry={content.retry}
        className="h-full content-center"
      />
    );
  } else if (!view) {
    body = (
      <>
        <DocumentPageSkeleton />
        <LoadingStatus />
      </>
    );
  } else {
    body = (
      <CanvasDocumentView
        key={content.key}
        ref={canvas}
        document={view.document}
        mediaBase={mediaBase}
        editing
        zoom={view.scale}
        view={{
          options: {
            scale: view.scale,
            table: view.tableOptions(),
            contextMenuDisableKeys: [...MENU_ITEMS_LEFT_OUT, ...IN_DRAWERS],
          },
          className: cn(
            "touch-pan-x touch-pan-y p-0",
            String.raw`[&_.ce-table-tool\_\_border]:hidden! [&_.ce-table-tool\_\_select]:hidden! [&_.resizer-handle]:hidden!`,
          ),
        }}
        label={t`Document`}
        onReady={ready}
        onFailed={(error) => {
          setOpened(null);
          setFailure(error);
          onEditor(null);
        }}
        onPicture={(file) => opened?.tools.insertPicture(file)}
      />
    );
  }

  const room = { below: screen.below, highest: Math.round(screen.height * HIGHEST_DRAWER) };
  const drawerProps = { room, bar, onHeight: setDrawerHeight, onClose: closeDrawer };

  return (
    <TooltipProvider>
      <div
        data-slot="phone-editing"
        inert={inert || finishing}
        style={{ top: screen.top, height: screen.height }}
        className="absolute inset-x-0 flex flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pl-[env(safe-area-inset-left,0px)]"
      >
        <header
          ref={bar}
          {...partOfEditor}
          data-slot="phone-editing-bar"
          className="flex shrink-0 flex-wrap items-center border-b px-1 pt-1.5"
        >
          <Button
            type="button"
            className="me-auto mb-1.5 h-11 shrink-0"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void finish()}
          >
            {t`Done`}
          </Button>
          <div className="mb-1.5 flex shrink-0 items-center">
            <BarButton
              label={t`Undo`}
              disabled={!canUndo}
              onClick={() => opened?.tools.run(({ command }) => command.executeUndo())}
            >
              <Undo2Icon aria-hidden="true" />
            </BarButton>
            <BarButton
              label={t`Redo`}
              disabled={!canRedo}
              onClick={() => opened?.tools.run(({ command }) => command.executeRedo())}
            >
              <Redo2Icon aria-hidden="true" />
            </BarButton>
            <BarButton
              ref={formatButton}
              label={t`Format`}
              aria-expanded={drawer === "format"}
              className="text-base"
              onClick={() => showDrawer("format")}
            >
              Aa
            </BarButton>
            <BarButton
              ref={insertButton}
              label={t`Insert`}
              aria-expanded={drawer === "insert"}
              onClick={() => showDrawer("insert")}
            >
              <PlusIcon aria-hidden="true" />
            </BarButton>
            <PhoneMenu actions={menu} triggerRef={menuButton} />
          </div>
          <div className="flex min-h-7 min-w-0 basis-full items-center gap-2 px-3 text-sm text-muted-foreground min-[30rem]:order-first min-[30rem]:mb-1.5 min-[30rem]:basis-0 min-[30rem]:grow">
            <TitleInput key={title} title={title} onRename={onRename} />
            {draft ? <span className="sr-only">{t`Draft`}</span> : null}
            <SaveStatus state={saveState} onRetry={onRetrySave} />
          </div>
        </header>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <main
            ref={container}
            aria-label={title}
            className="relative flex min-h-0 flex-1 flex-col"
          >
            <div
              ref={(element) => {
                if (element) setWidth((known) => known ?? element.clientWidth);
              }}
            />
            {body}
          </main>
          {draft ? <DraftMark /> : null}
        </div>
        <div aria-hidden="true" className="shrink-0" style={{ height: drawerHeight }} />
      </div>
      {opened ? (
        <EditorContext value={opened.tools}>
          <FormatDrawer
            {...drawerProps}
            open={drawer === "format"}
            focusAfter={() => focusAfter(formatButton.current)}
          />
          <InsertDrawer
            {...drawerProps}
            open={drawer === "insert"}
            focusAfter={() => focusAfter(insertButton.current)}
          />
        </EditorContext>
      ) : null}
      {outline.length >= HEADINGS_FOR_CONTENTS ? (
        <ContentsSheet
          title={title}
          outline={outline}
          open={contentsOpen}
          finalFocus={menuButton}
          onClose={() => setContentsOpen(false)}
          onSelect={goToHeading}
        />
      ) : null}
    </TooltipProvider>
  );
}
