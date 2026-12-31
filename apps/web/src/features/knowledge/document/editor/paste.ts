import type { I18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import type { Editor } from "@tiptap/core";
import {
  DOMParser,
  DOMSerializer,
  Fragment,
  Slice,
  type Node,
  type ParseOptions,
  type ResolvedPos,
} from "@tiptap/pm/model";
import { __pastedCells, isInTable, selectedRect } from "@tiptap/pm/tables";
import type { EditorProps, EditorView } from "@tiptap/pm/view";

import { toast } from "@/components/ui/toast-manager";
import { clipboardSerializer } from "@/features/knowledge/document/editor/copied";
import { insertBlocks, lineAfter } from "@/features/knowledge/document/editor/insert-blocks";
import { fitsLimits } from "@/features/knowledge/document/editor/limits";
import { readPasted } from "@/features/knowledge/document/editor/pasted-document";
import { holdStyles } from "@/features/knowledge/document/editor/pasted-look";
import { isTakeableSource, localSource } from "@/features/knowledge/document/editor/picture-node";
import { insertPictures } from "@/features/knowledge/document/editor/pictures";
import { withoutTables } from "@/features/knowledge/document/editor/table-flat";
import { MOST_COLUMNS, MOST_ROWS } from "@/features/knowledge/document/editor/table-grid";
import { filesIn } from "@/shared/editor/files";

type Notes = { lostPictures: number; isTooBig: boolean };
const nothingLost: Notes = { lostPictures: 0, isTooBig: false };

const isOneTable = ({ content, openStart }: Slice) =>
  openStart <= 1 && content.childCount === 1 && content.firstChild?.type.name === "table";

const isTablePart = /^table/;

function insideOneCell(slice: Slice): Slice {
  let { content, openStart, openEnd } = slice;
  while (
    openStart > 1 &&
    openEnd > 1 &&
    content.childCount === 1 &&
    isTablePart.test(content.firstChild?.type.name ?? "")
  ) {
    content = (content.firstChild as Node).content;
    openStart--;
    openEnd--;
  }
  const isInCell = !isTablePart.test(content.firstChild?.type.name ?? "");
  return isInCell && content !== slice.content ? new Slice(content, openStart, openEnd) : slice;
}

function lostIn(dom: Element): number {
  return [...dom.querySelectorAll("img")].filter((picture) => {
    if (picture.hasAttribute("data-name") || picture.hasAttribute("data-source")) return false;
    return !isTakeableSource(localSource(picture.getAttribute("src") ?? "", location.origin));
  }).length;
}

function takesCells(view: EditorView, slice: Slice): boolean {
  if (!isInTable(view.state)) return true;
  const cells = __pastedCells(slice);
  if (!cells) return true;
  const { left, top } = selectedRect(view.state);
  return left + cells.width <= MOST_COLUMNS && top + cells.height <= MOST_ROWS;
}

function plainText(text: string, $context: ResolvedPos): Slice {
  const { schema } = $context.doc.type;
  const marks = $context.marks();
  const lines = text.split(/(?:\r\n?|\n)+/).map((line) => {
    const clean = line.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
    return schema.node("paragraph", null, clean === "" ? [] : [schema.text(clean, marks)]);
  });
  return Slice.maxOpen(Fragment.fromArray(lines));
}

export function pasteProps(i18n: () => I18n, editor: () => Editor): EditorProps {
  let notes = nothingLost;
  let dropPos: number | null = null;

  const isAccepted = (view: EditorView, slice: Slice, $at: ResolvedPos): boolean => {
    const { lostPictures, isTooBig } = notes;
    notes = nothingLost;
    const depth = Math.max(1, $at.depth);
    if (isTooBig || !takesCells(view, slice) || !fitsLimits(view.state.doc, slice.content, depth)) {
      toast.add({ type: "error", title: i18n()._(msg`Pasted content is too large`) });
      return false;
    }
    if (lostPictures > 0) {
      toast.add({
        type: "warning",
        title: plural(lostPictures, {
          one: "# picture couldn’t be pasted · Add it from a file",
          other: "# pictures couldn’t be pasted · Add them from files",
        }),
      });
    }
    return true;
  };

  const clipboardParser = {
    parseSlice(dom: HTMLElement, options?: ParseOptions): Slice {
      const { schema } = editor();
      if (dom.querySelector("[data-pm-slice]")) {
        notes = { lostPictures: lostIn(dom), isTooBig: false };
        return DOMParser.fromSchema(schema).parseSlice(dom, options);
      }
      const { content, ...found } = readPasted(schema, dom, true);
      notes = found;
      return new Slice(content, 0, 0);
    },
  };

  return {
    clipboardParser: clipboardParser as unknown as DOMParser,
    clipboardSerializer: {
      serializeFragment: (...given: Parameters<DOMSerializer["serializeFragment"]>) =>
        clipboardSerializer(editor()).serializeFragment(...given),
    } as DOMSerializer,
    clipboardTextParser: plainText,
    transformPastedHTML: holdStyles,
    transformPasted: (pasted, view) => {
      if (view.dragging) return pasted;
      const slice = insideOneCell(pasted);
      const { doc, selection } = view.state;
      const $at = dropPos === null ? selection.$from : doc.resolve(dropPos);
      if ($at.depth <= 1 || isOneTable(slice)) return slice;
      const flat = withoutTables(slice.content);
      return flat.eq(slice.content) ? slice : Slice.maxOpen(flat);
    },
    handleDOMEvents: {
      drop: (view, event) => {
        dropPos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
        setTimeout(() => {
          dropPos = null;
        });
        return false;
      },
    },
    handlePaste: (view, event, slice) => {
      const files = filesIn(event.clipboardData);
      if (files.length > 0) {
        notes = nothingLost;
        insertPictures(editor(), files);
        return true;
      }
      const { $from } = view.state.selection;
      if (!isAccepted(view, slice, $from)) return true;
      if (!isOneTable(slice) || isInTable(view.state) || !slice.content.firstChild) return false;
      const { tr } = view.state;
      if (!view.state.selection.empty) tr.deleteSelection();
      const start = insertBlocks(tr, [slice.content.firstChild], { topOnly: true });
      lineAfter(tr, start + slice.content.size);
      view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
      return true;
    },
    handleDrop: (view, event, slice, isMoved) => {
      const files = view.dragging ? [] : filesIn(event.dataTransfer);
      if (files.length > 0) {
        event.preventDefault();
        insertPictures(editor(), files, dropPos ?? undefined);
        return true;
      }
      if (isMoved) return false;
      const $at = dropPos === null ? view.state.selection.$from : view.state.doc.resolve(dropPos);
      if (isAccepted(view, slice, $at)) return false;
      event.preventDefault();
      return true;
    },
  };
}
