import type { Editor } from "@tiptap/core";
import { Selection } from "@tiptap/pm/state";

import { caretAtOffset, typedTail } from "@/shared/editor/caret";

export type EditorStart = { x: number; y: number } | { offset: number } | "end";

function putBackTypedTail(editor: Editor, source: string) {
  const { newLine, text } = typedTail(source);
  if (!newLine && text === "") return;
  const { state } = editor;
  const { schema, tr } = state;
  const content = text === "" ? [] : [schema.text(text)];
  if (newLine) tr.insert(tr.doc.content.size, schema.node("paragraph", null, content));
  else {
    const last = Selection.atEnd(tr.doc).$from;
    if (!last.parent.inlineContent) return;
    tr.insert(last.pos, content);
  }
  editor.view.dispatch(tr.setMeta("addToHistory", false).setMeta("preventUpdate", true));
}

export function placeCaret(editor: Editor, source: string, start: EditorStart) {
  if (start !== "end" && "offset" in start) {
    const atEnd = start.offset >= source.trimEnd().length;
    if (atEnd) putBackTypedTail(editor, source);
    const { doc } = editor.state;
    editor.commands.focus(atEnd ? "end" : caretAtOffset(editor.schema, doc, source, start.offset), {
      scrollIntoView: false,
    });
    editor.view.focus();
    return;
  }
  const at = start === "end" ? null : editor.view.posAtCoords({ left: start.x, top: start.y })?.pos;
  editor.commands.focus(at ?? "end", { scrollIntoView: start === "end" });
  editor.view.focus();
}
