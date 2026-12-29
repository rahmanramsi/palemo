import { useLingui } from "@lingui/react";
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type Ref } from "react";

import {
  fontsUsed,
  loadDocumentFonts,
  loadFontsForTyping,
  whenRareLettersArrive,
  withFontsOf,
} from "@/features/knowledge/canvas/document-fonts";
import {
  fittedScale,
  widthScale,
  withPictureUrls,
} from "@/features/knowledge/canvas/document-model";
import {
  loadCanvasEditor,
  type CanvasDocument,
  type CanvasEditorInstance,
  type CanvasElement,
} from "@/features/knowledge/canvas/editor-library";
import {
  bandOptions,
  defaultFontOf,
  editorOptions,
  SCROLLER_ID,
} from "@/features/knowledge/canvas/editor-options";
import { shownPageWidth, type ZoomChoice } from "@/features/knowledge/canvas/editor-state";
import { editorTexts } from "@/features/knowledge/canvas/editor-texts";
import { pastedElements } from "@/features/knowledge/canvas/pasted-content";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { cn } from "@/shared/lib/utils";

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const PAGE_GUTTER_PX = 32;

function openingPageWidth({ options }: CanvasDocument): number {
  return options["paperDirection"] === "horizontal"
    ? Number(options["height"] ?? A4_HEIGHT_PX)
    : Number(options["width"] ?? A4_WIDTH_PX);
}

function measureAgain({ command, draw }: CanvasEditorInstance) {
  const text = draw.getTextParticle();
  text.cacheMeasureText.clear();
  text.cacheMeasureBasis.clear();
  const { startIndex, endIndex } = command.getRange();
  draw.render({
    curIndex: endIndex,
    isSetCursor: startIndex >= 0 && startIndex === endIndex,
    isSubmitHistory: false,
  });
}

function pictureIn(files: FileList | undefined): File | undefined {
  return [...(files ?? [])].find((file) => file.type.startsWith("image/"));
}

function takeOverPasteAndDrop(
  editor: CanvasEditorInstance,
  defaultFont: string,
  onPicture: (file: File) => void,
) {
  const insert = (elements: CanvasElement[]) => {
    if (elements.length === 0) return;
    withFontsOf(elements, defaultFont, () => editor.command.executeInsertElementList(elements));
  };
  editor.override.paste = (event) => {
    const clipboard = event?.clipboardData;
    if (!clipboard) return { preventDefault: true };
    const picture = pictureIn(clipboard.files);
    const text = clipboard.getData("text/plain");
    if (!picture && editor.command.getIsEditorClipboardText(text)) return { preventDefault: false };
    if (picture && text === "") onPicture(picture);
    else insert(pastedElements(clipboard.getData("text/html"), text));
    return { preventDefault: true };
  };
  editor.override.drop = (event) => {
    event.preventDefault();
    const picture = pictureIn(event.dataTransfer?.files);
    if (picture) onPicture(picture);
    return { preventDefault: true };
  };
}

export type CanvasHandle = { editor: () => CanvasEditorInstance | null; refit: () => void };

export function CanvasDocumentView({
  ref,
  document: stored,
  mediaBase,
  editing,
  zoom,
  view,
  label,
  onReady,
  onFailed,
  onPicture,
  onScroll,
}: {
  ref: Ref<CanvasHandle>;
  document: CanvasDocument;
  mediaBase: string;
  editing: boolean;
  zoom: ZoomChoice;
  view?: { options: Record<string, unknown>; className: string };
  label: string;
  onReady: (editor: CanvasEditorInstance) => void;
  onFailed: (error: unknown) => void;
  onPicture: (file: File) => void;
  onScroll?: () => void;
}) {
  const { i18n } = useLingui();
  const host = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const instance = useRef<CanvasEditorInstance | null>(null);
  const [ready, setReady] = useState(false);

  const available = () => (scroller.current?.clientWidth ?? A4_WIDTH_PX) - PAGE_GUTTER_PX;
  const fit = () => {
    const editor = instance.current;
    if (!editor || view) return;
    const width = shownPageWidth(editor);
    const scale =
      zoom === "auto"
        ? fittedScale(available(), width)
        : zoom === "fit"
          ? widthScale(available(), width)
          : zoom;
    editor.command.executePageScale(scale);
  };
  const refit = useEffectEvent(fit);
  const opened = useEffectEvent(onReady);
  const failed = useEffectEvent(onFailed);
  const addPicture = useEffectEvent(onPicture);
  const openingOptions = useEffectEvent(() => ({
    ...editorOptions({
      document: stored,
      editing,
      scale: fittedScale(available(), openingPageWidth(stored)),
      i18n,
    }),
    ...view?.options,
  }));

  useImperativeHandle(ref, () => ({ editor: () => instance.current, refit: fit }));

  useEffect(() => {
    let stopped = false;
    const defaultFont = defaultFontOf(stored);
    const forgetFonts = whenRareLettersArrive(() => {
      const editor = instance.current;
      if (!editor) return;
      const uses = fontsUsed({ main: editor.command.getElementList() }, defaultFont);
      if (uses.some(({ extended }) => extended)) measureAgain(editor);
    });
    void Promise.all([loadCanvasEditor(), loadDocumentFonts(stored.data, defaultFont)])
      .then(([Editor]) => {
        const container = host.current;
        if (stopped || !container) return;
        const data = withPictureUrls(stored.data, mediaBase);
        const editor = new Editor(container, data, openingOptions());
        editor.register.langMap(i18n.locale, editorTexts(i18n));
        takeOverPasteAndDrop(editor, defaultFont, (file) => addPicture(file));
        instance.current = editor;
        if (JSON.stringify(stored.data).includes('"surround"')) {
          requestAnimationFrame(() => {
            if (stopped) return;
            editor.draw.invalidateSurroundLayout();
            editor.draw.render({ isSetCursor: false, isSubmitHistory: false });
          });
        }
        setReady(true);
        opened(editor);
      })
      .catch((error: unknown) => {
        if (!stopped) failed(error);
      });
    return () => {
      stopped = true;
      forgetFonts();
      instance.current?.destroy();
      instance.current = null;
    };
  }, [stored, mediaBase, i18n]);

  useEffect(() => {
    const command = instance.current?.command;
    if (!ready || !command) return;
    command.executeUpdateOptions(bandOptions(stored, editing));
    command.executeMode(editing ? "edit" : "readonly");
    if (editing) void loadFontsForTyping(stored.data, defaultFontOf(stored));
  }, [ready, editing, stored]);

  useEffect(() => {
    const element = scroller.current;
    if (!ready || !element) return;
    const observer = new ResizeObserver(() => refit());
    observer.observe(element);
    return () => observer.disconnect();
  }, [ready, zoom]);

  return (
    <div
      ref={scroller}
      id={SCROLLER_ID}
      role="region"
      aria-label={label}
      tabIndex={0}
      onScroll={onScroll}
      className={cn(
        "relative min-h-0 flex-1 overflow-auto overscroll-contain bg-muted p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        view?.className,
      )}
    >
      {ready ? null : (
        <div className="absolute inset-0 flex justify-center p-4">
          <SkeletonBlock className="h-full w-full max-w-[794px] rounded-none" />
        </div>
      )}
      <div
        ref={host}
        data-slot="canvas-document"
        className="mx-auto w-fit [&_.ce-table-tool\_\_col]:hidden! [&_.ce-table-tool\_\_quick\_\_add]:hidden! [&_.ce-table-tool\_\_row]:hidden!"
      />
    </div>
  );
}
