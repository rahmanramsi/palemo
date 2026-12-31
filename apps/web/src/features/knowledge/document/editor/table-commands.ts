import type { Editor } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  isInTable,
  selectedRect,
} from "@tiptap/pm/tables";

import {
  caretInside,
  insertBlocks,
  lineAfter,
} from "@/features/knowledge/document/editor/insert-blocks";
import { MOST_COLUMNS, MOST_ROWS } from "@/features/knowledge/document/editor/table-grid";

export type TableChange = "above" | "below" | "left" | "right" | "row" | "column" | "table";

const commands = {
  above: addRowBefore,
  below: addRowAfter,
  left: addColumnBefore,
  right: addColumnAfter,
  row: deleteRow,
  column: deleteColumn,
  table: deleteTable,
};

function allowed(state: EditorState, change: TableChange): TableChange | null {
  const { map, top, bottom, left, right } = selectedRect(state);
  switch (change) {
    case "above":
    case "below":
      return map.height < MOST_ROWS ? change : null;
    case "left":
    case "right":
      return map.width < MOST_COLUMNS ? change : null;
    case "row":
      return top === 0 && bottom === map.height ? "table" : change;
    case "column":
      return left === 0 && right === map.width ? "table" : change;
    default:
      return change;
  }
}

export function changeTable(
  state: EditorState,
  change: TableChange,
  dispatch?: (tr: Transaction) => void,
): boolean {
  if (!isInTable(state)) return false;
  const possible = allowed(state, change);
  return possible !== null && commands[possible](state, dispatch);
}

export function editTable(editor: Editor, change: TableChange): boolean {
  const done = changeTable(editor.state, change, (tr) => editor.view.dispatch(tr.scrollIntoView()));
  editor.view.focus();
  return done;
}

export const canEditTable = (editor: Editor, change: TableChange): boolean =>
  isInTable(editor.state) && allowed(editor.state, change) !== null;

export function newTable(schema: Schema, rows: number, columns: number) {
  const cells = Array.from({ length: columns }, () =>
    schema.node("tableCell", null, [schema.node("paragraph")]),
  );
  const row = schema.node("tableRow", null, cells);
  return schema.node(
    "table",
    null,
    Array.from({ length: rows }, () => row),
  );
}

export function insertTable(editor: Editor, rows: number, columns: number) {
  const table = newTable(editor.schema, rows, columns);
  const { tr } = editor.state;
  const start = insertBlocks(tr, [table], { topOnly: true });
  lineAfter(tr, start + table.nodeSize);
  caretInside(tr, start);
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}
