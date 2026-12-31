import type { I18n } from "@lingui/core";
import { Editor } from "@tiptap/core";
import { Selection } from "@tiptap/extensions";

import { commentExtension } from "@/features/knowledge/document/editor/comment-mark";
import { documentKeys } from "@/features/knowledge/document/editor/document-keys";
import { setSlashParts, type SlashParts } from "@/features/knowledge/document/editor/editor-hooks";
import {
  matchingParts,
  slashParts,
  type InsertPart,
  type InsertPartGroup,
} from "@/features/knowledge/document/editor/insert-parts";
import { pasteProps } from "@/features/knowledge/document/editor/paste";
import { attachPictures, type Pictures } from "@/features/knowledge/document/editor/pictures";
import { documentExtensions } from "@/features/knowledge/document/editor/schema";
import { slashMenu } from "@/shared/editor/slash-command";

const CARET_ROOM = { top: 72, bottom: 72, left: 8, right: 8 };

export function createDocumentEditor({
  host,
  documentId,
  mediaBase,
  editable,
  label,
  pictures,
  slash,
  i18n,
  hint,
  onLeaveUp,
  onChange,
}: {
  host: HTMLElement;
  documentId: string;
  mediaBase: string;
  editable: boolean;
  label: () => string;
  pictures: Pictures;
  slash: SlashParts;
  i18n: () => I18n;
  hint: () => string;
  onLeaveUp: () => boolean;
  onChange: () => void;
}): Editor {
  let created: Editor | null = null;
  const attributes = (): Record<string, string> => {
    const common = { class: "doc-text", "aria-label": label() };
    if (!(created?.isEditable ?? editable)) return { ...common, role: "article", tabindex: "-1" };
    return {
      ...common,
      role: "textbox",
      "aria-multiline": "true",
      "aria-autocomplete": "list",
      "aria-haspopup": "listbox",
    };
  };
  const editor: Editor = new Editor({
    element: host,
    injectCSS: false,
    editable,
    extensions: [
      ...documentExtensions({
        documentId,
        mediaBase,
        pictures,
        comment: commentExtension(documentId),
      }),
      documentKeys({ hint, onLeaveUp }),
      Selection.configure({ className: "doc-selection" }),
      slashMenu<InsertPart, InsertPartGroup>({
        ...slash,
        container: document.body,
        floatingUi: { strategy: "fixed" },
        passKeysWhenEmpty: true,
        find: (query, one) =>
          one.isEditable
            ? matchingParts(slashParts(one), query, (message) => i18n()._(message))
            : [],
        pick: (one, range, part) => {
          one.chain().focus().deleteRange(range).run();
          part.run(one);
        },
      }),
    ],
    editorProps: {
      attributes,
      scrollThreshold: CARET_ROOM,
      scrollMargin: CARET_ROOM,
      ...pasteProps(i18n, () => editor),
    },
    onUpdate: onChange,
  });
  created = editor;
  attachPictures(editor, pictures);
  setSlashParts(editor, slash);
  return editor;
}
