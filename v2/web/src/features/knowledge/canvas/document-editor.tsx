import { Tabs } from "@base-ui/react/tabs";
import { useLingui } from "@lingui/react/macro";
import {
  use,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type Ref,
} from "react";
import { flushSync } from "react-dom";

import { TooltipProvider } from "@/components/ui/tooltip";
import { BottomBar } from "@/features/knowledge/canvas/bottom-bar";
import { CanvasDocumentView, type CanvasHandle } from "@/features/knowledge/canvas/canvas-document";
import { CommentToolContext } from "@/features/knowledge/canvas/comments/comment-context";
import { withFamily } from "@/features/knowledge/canvas/document-fonts";
import { toStored } from "@/features/knowledge/canvas/document-model";
import {
  applyFont,
  changePaper,
  fittedPicture,
  insertPageNumber,
  insertTable,
  putCaretInView,
  visiblePage,
} from "@/features/knowledge/canvas/editor-actions";
import type {
  CanvasDocument,
  CanvasEditorInstance,
  Margins,
} from "@/features/knowledge/canvas/editor-library";
import { defaultFontOf, SCROLLER_ID } from "@/features/knowledge/canvas/editor-options";
import {
  createEditorStore,
  EditorContext,
  initialState,
  stateAtCaret,
  tableState,
  useStoreValue,
  type EditorStore,
  type EditorTools,
} from "@/features/knowledge/canvas/editor-state";
import { EditorTabList, type EditorTab } from "@/features/knowledge/canvas/editor-tabs";
import { HOME_TOOLS } from "@/features/knowledge/canvas/home-tools";
import { INSERT_TOOLS } from "@/features/knowledge/canvas/insert-tools";
import { LAYOUT_TOOLS } from "@/features/knowledge/canvas/layout-tools";
import { paperOf, type Paper } from "@/features/knowledge/canvas/paper";
import {
  isCommentShortcut,
  isLinkShortcut,
  isRedoWithShift,
} from "@/features/knowledge/canvas/shortcuts";
import { TABLE_TOOLS } from "@/features/knowledge/canvas/table-tools";
import {
  focusToolbar,
  pressTool,
  Toolbar,
  type ToolUnit,
} from "@/features/knowledge/canvas/toolbar";
import { countWordsWhenIdle } from "@/features/knowledge/canvas/word-count";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";

const WORD_COUNT_DELAY_MS = 800;
const CARET_MOVED_THE_PAGE_MS = 250;
const DEFAULT_SIZE_PX = 16;

const TOOLS: Record<EditorTab, ToolUnit[][]> = {
  home: HOME_TOOLS,
  insert: INSERT_TOOLS,
  layout: LAYOUT_TOOLS,
  table: TABLE_TOOLS,
};

export type AddedPicture = { name: string; width: number; height: number };

export type DocumentEditorHandle = {
  editor: () => CanvasEditorInstance | null;
  stored: () => CanvasDocument | null;
  storedInWorker: () => Promise<CanvasDocument> | null;
  focus: () => void;
  textInput: () => HTMLElement | null;
};

export type DocumentEditorProps = {
  ref?: Ref<DocumentEditorHandle>;
  document: CanvasDocument;
  mediaBase: string;
  editing: boolean;
  label: string;
  leading: ReactNode;
  trailing: ReactNode;
  menuActions: readonly DetailAction[];
  banner?: ReactNode;
  onReady: (editor: CanvasEditorInstance) => void;
  onFailed: (error: unknown) => void;
  onChange: () => void;
  addPicture: (file: File) => Promise<AddedPicture | null>;
};

function openingPaper({ options }: CanvasDocument): Paper {
  return {
    width: Number(options["width"] ?? 794),
    height: Number(options["height"] ?? 1123),
    paperDirection: options["paperDirection"] === "horizontal" ? "horizontal" : "vertical",
    margins: (options["margins"] as Margins | undefined) ?? [96, 96, 96, 96],
  };
}

function textInputOf(view: HTMLElement | null): HTMLTextAreaElement | null {
  return view?.querySelector<HTMLTextAreaElement>(".ce-inputarea") ?? null;
}

function showCaret({ command, draw }: CanvasEditorInstance) {
  const { startIndex, endIndex } = command.getRange();
  const { isImage, isDirectHit } = draw.getPosition().getPositionContext();
  if (startIndex < 0 || startIndex !== endIndex || (isImage && isDirectHit)) return;
  draw.getCursor().drawCursor({ isFocus: false });
}

type ToolSource = {
  editor: CanvasEditorInstance;
  store: EditorStore;
  stored: CanvasDocument;
  mediaBase: string;
  view: RefObject<HTMLElement | null>;
  canvas: RefObject<CanvasHandle | null>;
  callbacks: RefObject<Pick<DocumentEditorProps, "onChange" | "addPicture">>;
};

function editorTools({
  editor,
  store,
  stored,
  mediaBase,
  view,
  canvas,
  callbacks,
}: ToolSource): EditorTools {
  const textInput = () => textInputOf(view.current) ?? true;
  const focusText = () => textInputOf(view.current)?.focus({ preventScroll: true });
  const run: EditorTools["run"] = (action) => {
    putCaretInView(editor, store.get().page);
    action(editor);
  };
  const insertPicture = async (file: File) => {
    store.set({ addingPicture: true });
    try {
      const picture = await callbacks.current.addPicture(file);
      if (!picture) return;
      run(({ command }) =>
        command.executeImage({
          value: `${mediaBase}${picture.name}`,
          ...fittedPicture(editor, picture),
        }),
      );
    } finally {
      store.set({ addingPicture: false });
    }
  };
  return {
    store,
    editor,
    run,
    focusText,
    textInput,
    chooseFont: (family) =>
      withFamily(family, () => run(() => applyFont(editor, family, store.get().font))),
    insertTable: (rows, columns) =>
      withFamily(defaultFontOf(stored), () => run(() => insertTable(editor, rows, columns))),
    insertPicture: (file) => void insertPicture(file),
    insertPageNumber: (place) => run(() => insertPageNumber(editor, place)),
    changePaper: (change) =>
      run(() =>
        changePaper(editor, change, () => {
          const paper = paperOf(editor.command.getOptions());
          store.set({ paper, landscape: paper.paperDirection === "horizontal" });
          canvas.current?.refit();
          callbacks.current.onChange();
        }),
      ),
  };
}

export function DocumentEditor({
  ref,
  document: stored,
  mediaBase,
  editing,
  label,
  leading,
  trailing,
  menuActions,
  banner,
  onReady,
  onFailed,
  onChange,
  addPicture,
}: DocumentEditorProps) {
  const { t } = useLingui();
  const view = useRef<HTMLDivElement>(null);
  const canvas = useRef<CanvasHandle>(null);
  const caretMoved = useRef(0);
  const leavingBand = useRef(false);
  const callbacks = useRef({ onChange, addPicture });
  const [store] = useState<EditorStore>(() =>
    createEditorStore(
      initialState(
        openingPaper(stored),
        defaultFontOf(stored),
        Number(stored.options["defaultSize"] ?? DEFAULT_SIZE_PX),
      ),
    ),
  );
  const [tools, setTools] = useState<EditorTools | null>(null);
  const editor = tools?.editor ?? null;
  const commentTool = use(CommentToolContext);
  const [chosenTab, setTab] = useState<EditorTab>("home");
  const zoom = useStoreValue(store, (state) => state.zoom);
  const inTable = useStoreValue(store, (state) => state.inTable);
  const tab = chosenTab === "table" && !inTable ? "home" : chosenTab;
  if (tab !== chosenTab) setTab(tab);

  useEffect(() => {
    callbacks.current = { onChange, addPicture };
  });

  useImperativeHandle(
    ref,
    () => ({
      editor: () => canvas.current?.editor() ?? null,
      stored: () => {
        const command = canvas.current?.editor()?.command;
        if (!command) return null;
        return toStored(command.getValue(), {
          ...stored.options,
          ...paperOf(command.getOptions()),
        });
      },
      storedInWorker: () => {
        const open = canvas.current?.editor();
        if (!open) return null;
        const options = { ...stored.options, ...paperOf(open.command.getOptions()) };
        return open.command.getValueAsync().then((value) => toStored(value, options));
      },
      focus: () => {
        const open = canvas.current?.editor();
        if (!open) return;
        putCaretInView(open, store.get().page);
        textInputOf(view.current)?.focus({ preventScroll: true });
      },
      textInput: () => textInputOf(view.current),
    }),
    [store, stored],
  );

  useEffect(() => {
    if (!editor) return;
    let counting = countWordsWhenIdle(editor.command.getElementList, (words) =>
      store.set({ words }),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const recount = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        counting();
        counting = countWordsWhenIdle(editor.command.getElementList, (words) =>
          store.set({ words }),
        );
      }, WORD_COUNT_DELAY_MS);
    };
    const changed = () => {
      recount();
      callbacks.current.onChange();
    };
    const hasTurnedSections = JSON.stringify(stored.data).includes('"paperDirection"');
    let epoch = editor.draw.getMainHistoryEpoch();
    const { eventBus } = editor;
    eventBus.on("contentChange", changed);
    eventBus.on("rangeStyleChange", (style) => {
      if (style.type === null) return;
      caretMoved.current = performance.now();
      store.set(stateAtCaret(editor, style, { zone: store.get().zone, hasTurnedSections }));
      const now = editor.draw.getMainHistoryEpoch();
      if (now !== epoch && (style.undo || style.redo)) changed();
      epoch = now;
    });
    eventBus.on("zoneChange", (zone) => store.set({ zone }));
    eventBus.on("pageSizeChange", (pages) => store.set({ pages }));
    eventBus.on("pageScaleChange", (scale) => {
      if (scale !== store.get().scale) store.set({ scale });
    });
    store.set({
      pages: editor.draw.getPageList().length,
      scale: editor.command.getOptions().scale,
    });
    const input = textInputOf(view.current);
    const focused = () => showCaret(editor);
    const cellsPicked = () => requestAnimationFrame(() => store.set(tableState(editor)));
    input?.addEventListener("focus", focused);
    document.addEventListener("mouseup", cellsPicked);
    return () => {
      counting();
      clearTimeout(timer);
      input?.removeEventListener("focus", focused);
      document.removeEventListener("mouseup", cellsPicked);
    };
  }, [editor, store, stored]);

  const followScroll = () => {
    if (!editor || performance.now() - caretMoved.current < CARET_MOVED_THE_PAGE_MS) return;
    const scroller = view.current?.querySelector(`#${SCROLLER_ID}`);
    if (scroller) store.set({ page: visiblePage(editor, scroller.getBoundingClientRect()) });
  };

  const beforeEditorKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!editing || !editor) return;
    leavingBand.current = event.key === "Escape" && store.get().zone !== "main";
    if (event.altKey && event.key === "F10") {
      if (!focusToolbar(view.current)) return;
    } else if (isRedoWithShift(event.nativeEvent)) editor.command.executeRedo();
    else if (commentTool && isCommentShortcut(event.nativeEvent)) commentTool.comment();
    else if (isLinkShortcut(event.nativeEvent)) {
      flushSync(() => setTab("insert"));
      pressTool(view.current, "link");
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <TooltipProvider>
      <Tabs.Root
        ref={view}
        value={tab}
        onValueChange={(next: EditorTab) => setTab(next)}
        data-slot="document-editor"
        className="flex min-h-0 flex-1 flex-col"
      >
        <header
          data-slot="editor-top-bar"
          data-mode={editing ? "editing" : "viewing"}
          className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3"
        >
          <div
            className={
              editing
                ? "flex w-[clamp(10rem,26vw,24rem)] min-w-40 items-center gap-1"
                : "flex min-w-0 flex-1 items-center gap-1"
            }
          >
            {leading}
          </div>
          {editing ? <EditorTabList inTable={inTable} /> : null}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {trailing}
            <DetailOverflowMenu actions={menuActions} variant="ghost" />
          </div>
        </header>
        {editing ? (
          <Tabs.Panel value={tab} tabIndex={-1} className="h-12 shrink-0 outline-none">
            {tools ? (
              <EditorContext value={tools}>
                <Toolbar
                  key={tab}
                  label={
                    { home: t`Home`, insert: t`Insert`, layout: t`Layout`, table: t`Table` }[tab]
                  }
                  units={TOOLS[tab]}
                />
              </EditorContext>
            ) : (
              <div className="h-12 border-b bg-background" />
            )}
          </Tabs.Panel>
        ) : null}
        {banner}
        <div
          className="flex min-h-0 flex-1 flex-col"
          onKeyDownCapture={beforeEditorKeys}
          onKeyDown={(event) => {
            if (leavingBand.current) event.stopPropagation();
          }}
        >
          <CanvasDocumentView
            ref={canvas}
            document={stored}
            mediaBase={mediaBase}
            editing={editing}
            zoom={zoom}
            label={label}
            onReady={(opened) => {
              setTools(
                editorTools({ editor: opened, store, stored, mediaBase, view, canvas, callbacks }),
              );
              onReady(opened);
            }}
            onFailed={onFailed}
            onPicture={(file) => tools?.insertPicture(file)}
            onScroll={followScroll}
          />
        </div>
        <BottomBar store={store} />
      </Tabs.Root>
    </TooltipProvider>
  );
}
