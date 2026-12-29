import { withFamily } from "@/features/knowledge/canvas/document-fonts";
import type { AddedPicture } from "@/features/knowledge/canvas/document-editor";
import {
  applyFont,
  insertPageNumber,
  insertTable,
  putCaretInView,
  visiblePage,
} from "@/features/knowledge/canvas/editor-actions";
import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import { defaultFontOf } from "@/features/knowledge/canvas/editor-options";
import {
  stateAtCaret,
  type EditorStore,
  type EditorTools,
} from "@/features/knowledge/canvas/editor-state";
import type { Keyboard } from "@/features/knowledge/canvas/phone-editing/keyboard";
import type { NarrowView } from "@/features/knowledge/canvas/phone-editing/narrow-view";

export function phoneTools({
  editor,
  store,
  view,
  mediaBase,
  scroller,
  keyboard,
  addPicture,
}: {
  editor: CanvasEditorInstance;
  store: EditorStore;
  view: NarrowView;
  mediaBase: string;
  scroller: HTMLElement;
  keyboard: Keyboard;
  addPicture: (file: File) => Promise<AddedPicture | null>;
}): EditorTools {
  const run: EditorTools["run"] = (action) => {
    keyboard.keepAsItIs();
    putCaretInView(editor, visiblePage(editor, scroller.getBoundingClientRect()));
    action(editor);
  };
  const insertPicture = async (file: File) => {
    store.set({ addingPicture: true });
    try {
      const picture = await addPicture(file);
      if (!picture) return;
      const { width, height } = view.room;
      const ratio = Math.min(1, width / picture.width, height / picture.height);
      run(({ command }) =>
        command.executeImage({
          value: `${mediaBase}${picture.name}`,
          width: Math.round(picture.width * ratio),
          height: Math.round(picture.height * ratio),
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
    focusText: () => keyboard.keepAsItIs(),
    textInput: () => true,
    chooseFont: (family) =>
      withFamily(family, () => run(() => applyFont(editor, family, store.get().font))),
    insertTable: (rows, columns) =>
      withFamily(defaultFontOf(view.document), () => run(() => insertTable(editor, rows, columns))),
    insertPicture: (file) => void insertPicture(file),
    insertPageNumber: (place) => run(() => insertPageNumber(editor, place)),
    changePaper: () => undefined,
  };
}

export function followEditor(
  editor: CanvasEditorInstance,
  store: EditorStore,
  onChange: () => void,
) {
  const { eventBus, draw } = editor;
  let epoch = draw.getMainHistoryEpoch();
  eventBus.on("contentChange", onChange);
  eventBus.on("rangeStyleChange", (style) => {
    if (style.type === null) return;
    store.set(stateAtCaret(editor, style, { zone: store.get().zone, hasTurnedSections: false }));
    const now = draw.getMainHistoryEpoch();
    if (now !== epoch && (style.undo || style.redo)) onChange();
    epoch = now;
  });
  eventBus.on("zoneChange", (zone) => store.set({ zone }));
}
