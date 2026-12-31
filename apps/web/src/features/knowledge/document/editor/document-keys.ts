import { Extension, type Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection, Plugin, Selection, TextSelection } from "@tiptap/pm/state";
import { goToNextCell } from "@tiptap/pm/tables";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { hooksOf } from "@/features/knowledge/document/editor/editor-hooks";
import { lineAfter } from "@/features/knowledge/document/editor/insert-blocks";
import { DEEPEST_LINE } from "@/features/knowledge/document/editor/limits";
import { moveBlockAtCaret } from "@/features/knowledge/document/editor/move-block";
import { holdsMod } from "@/features/knowledge/document/editor/platform";
import { changeTable } from "@/features/knowledge/document/editor/table-commands";

function nextCell(editor: Editor): boolean {
  if (editor.commands.sinkListItem("listItem")) return true;
  const go = () => goToNextCell(1)(editor.state, (tr) => editor.view.dispatch(tr.scrollIntoView()));
  if (go()) return true;
  return changeTable(editor.state, "below", (tr) => editor.view.dispatch(tr)) && go();
}

function linkAtCaret(editor: Editor): string | null {
  return (editor.getAttributes("link") as { href?: string }).href ?? null;
}

const DRAG_STARTS_PX = 4;

function hrefAt({ target, button }: MouseEvent): string | null {
  if (!(target instanceof Element) || button !== 0) return null;
  return target.closest("a[href]")?.getAttribute("href") ?? null;
}

function leavesUp(view: EditorView): boolean {
  const { doc, selection } = view.state;
  if (selection instanceof NodeSelection) return selection.from === 0;
  if (!selection.empty) return false;
  const { $from } = selection;
  if ($from.depth === 0) return $from.pos === 0;
  const above = Selection.findFrom(doc.resolve($from.before(1)), -1);
  if (above || !view.endOfTextblock("up")) return false;
  return Selection.atStart(doc).$from.sameParent($from);
}

const isBlankLine = (node: Node) => node.type.name === "paragraph" && node.content.size === 0;

export type DocumentKeyOptions = {
  hint: () => string;
  onLeaveUp: () => boolean;
};

export const documentKeys = (options: DocumentKeyOptions) =>
  Extension.create({
    name: "documentKeys",
    priority: 1000,
    addKeyboardShortcuts() {
      const { editor } = this;
      const call = (name: "editLink" | "focusToolbar" | "comment") => () => {
        const hook = hooksOf(editor)[name];
        hook?.();
        return hook !== undefined;
      };
      return {
        "Alt-Shift-ArrowUp": () => editor.isEditable && moveBlockAtCaret(editor, -1),
        "Alt-Shift-ArrowDown": () => editor.isEditable && moveBlockAtCaret(editor, 1),
        "Mod-k": call("editLink"),
        "Mod-Alt-m": call("comment"),
        "Alt-F10": () => {
          const { focusBubble, focusToolbar } = hooksOf(editor);
          (focusBubble ?? focusToolbar)?.();
          return true;
        },
        "Alt-Enter": () => {
          const href = linkAtCaret(editor);
          if (href) hooksOf(editor).openAddress?.(href);
          return href !== null;
        },
        ArrowUp: () => leavesUp(editor.view) && options.onLeaveUp(),
        Tab: () => editor.isActive("table") && editor.isEditable && nextCell(editor),
      };
    },
    addProseMirrorPlugins() {
      const { editor } = this;
      let pressedAt = { x: 0, y: 0 };
      return [
        new Plugin({
          filterTransaction: (tr) =>
            !tr.docChanged ||
            tr.getMeta("preventUpdate") === true ||
            tr.selection.$from.depth <= DEEPEST_LINE,
          props: {
            decorations: ({ doc, selection }) => {
              const { $from, empty } = selection;
              if (!empty || $from.depth !== 1 || !isBlankLine($from.parent) || !editor.isEditable) {
                return null;
              }
              const line = Decoration.node($from.before(), $from.after(), {
                class: "doc-blank",
                "data-hint": options.hint(),
              });
              return DecorationSet.create(doc, [line]);
            },
            handleDOMEvents: {
              mousedown: (_view, event) => {
                pressedAt = { x: event.clientX, y: event.clientY };
                if (!hrefAt(event) || !holdsMod(event)) return false;
                event.preventDefault();
                return true;
              },
              click: (view, event) => {
                const href = hrefAt(event);
                if (!href) return false;
                event.preventDefault();
                const isDrag =
                  Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) >
                  DRAG_STARTS_PX;
                const isAsked = holdsMod(event) || (!view.editable && !isDrag);
                if (isAsked) hooksOf(editor).openAddress?.(href);
                return isAsked;
              },
            },
          },
        }),
      ];
    },
  });
