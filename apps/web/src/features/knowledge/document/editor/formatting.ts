import type { Editor } from "@tiptap/core";
import { redoDepth, undoDepth } from "@tiptap/pm/history";
import { isInTable } from "@tiptap/pm/tables";

import { typedHref } from "@/features/knowledge/document/editor/link-address";
import { canAddPictures } from "@/features/knowledge/document/editor/pictures";

export type TextStyle = "text" | "1" | "2" | "3";

export type Formatting = {
  canUndo: boolean;
  canRedo: boolean;
  style: TextStyle;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  bulletList: boolean;
  orderedList: boolean;
  quote: boolean;
  highlight: string | null;
  href: string | null;
  hasSelection: boolean;
  isPlain: boolean;
  inTable: boolean;
  takesPictures: boolean;
};

export function formattingOf(editor: Editor): Formatting {
  const { state } = editor;
  const { $from, empty } = state.selection;
  const level = editor.isActive("heading")
    ? Number((editor.getAttributes("heading") as { level?: number }).level ?? 1)
    : 0;
  const lists = Array.from({ length: $from.depth }, (_, i) => $from.node(i + 1).type.name).filter(
    (name) => name === "bulletList" || name === "orderedList",
  );
  const list = lists.at(-1);
  const marked = (name: string) => editor.isActive(name);
  return {
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
    style: level === 0 ? "text" : (String(Math.min(level, 3)) as TextStyle),
    bold: marked("bold"),
    italic: marked("italic"),
    underline: marked("underline"),
    strike: marked("strike"),
    code: marked("code"),
    bulletList: list === "bulletList",
    orderedList: list === "orderedList",
    quote: marked("blockquote"),
    highlight: (editor.getAttributes("highlight") as { color?: string }).color ?? null,
    href: (editor.getAttributes("link") as { href?: string }).href ?? null,
    hasSelection: !empty,
    isPlain: $from.parent.type.name === "codeBlock",
    inTable: isInTable(state),
    takesPictures: canAddPictures(editor),
  };
}

export type Alignment = "center" | "right" | "justify" | null;
export type Layout = {
  alignment: Alignment;
  color: string | null;
  canIndent: boolean;
  canOutdent: boolean;
};

export function layoutOf(editor: Editor): Layout {
  const { $from } = editor.state.selection;
  let block = $from.parent.isTextblock ? $from.parent : $from.nodeAfter;
  while (block && !block.isTextblock) block = block.firstChild;
  const can = editor.can();
  return {
    alignment: (block?.attrs["textAlign"] as Alignment | undefined) ?? null,
    color: (editor.getAttributes("textColor") as { color?: string }).color ?? null,
    canIndent: can.sinkListItem("listItem"),
    canOutdent: can.liftListItem("listItem"),
  };
}

export function setAlignment(editor: Editor, textAlign: Alignment) {
  editor
    .chain()
    .focus()
    .updateAttributes("paragraph", { textAlign })
    .updateAttributes("heading", { textAlign })
    .run();
}

export function setTextStyle(editor: Editor, style: TextStyle) {
  const chain = editor.chain().focus();
  if (style === "text") chain.setParagraph().run();
  else chain.setHeading({ level: Number(style) as 1 | 2 | 3 }).run();
}

function setColor(editor: Editor, mark: "highlight" | "textColor", color: string | null) {
  const chain = editor.chain().focus();
  if (color === null) chain.unsetMark(mark, { extendEmptyMarkRange: true }).run();
  else chain.setMark(mark, { color }).run();
}

export const setHighlight = (editor: Editor, color: string | null) =>
  setColor(editor, "highlight", color);

export const setTextColor = (editor: Editor, color: string | null) =>
  setColor(editor, "textColor", color);

export function removeLink(editor: Editor) {
  editor.chain().focus().extendMarkRange("link").unsetLink().run();
}

export function applyLink(editor: Editor, address: string): boolean {
  const href = typedHref(address);
  if (href === null) return false;
  const { empty } = editor.state.selection;
  const chain = editor.chain().focus();
  if (empty && !editor.isActive("link")) {
    chain
      .insertContent([
        { type: "text", text: address.trim(), marks: [{ type: "link", attrs: { href } }] },
      ])
      .run();
    return true;
  }
  chain.extendMarkRange("link").setLink({ href }).run();
  return true;
}
