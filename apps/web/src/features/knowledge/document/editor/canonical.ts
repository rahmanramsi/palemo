import type { JSONContent } from "@tiptap/core";
import type { Mark, Node, Schema } from "@tiptap/pm/model";
import { TableMap } from "@tiptap/pm/tables";

import { isHexColor } from "@/features/knowledge/document/editor/colors";
import { storedHref } from "@/features/knowledge/document/editor/link-address";
import { MOST_COLUMNS, regularGrid } from "@/features/knowledge/document/editor/table-grid";
import { wellFormed } from "@/features/knowledge/document/editor/text";
import type { StoredDocument } from "@/features/knowledge/document/editor/types";

const LONGEST_ALT = 500;
const LARGEST_PICTURE = 10_000;
const WIDEST_COLUMN = 2000;
const LAST_LIST_NUMBER = 999_999_999;

export const alignments = ["center", "right", "justify"] as const;
export const numberings = ["lower-alpha", "upper-alpha", "lower-roman", "upper-roman"] as const;
export type Alignment = (typeof alignments)[number];
export type Numbering = (typeof numberings)[number];

const pictureName = /^[0-9a-f]{32}\.(?:png|jpg|gif|webp)$/;
const commentId = /^[A-Za-z0-9_-]{1,64}$/;

export const isPictureName = (name: unknown): name is string =>
  typeof name === "string" && pictureName.test(name);
export const isCommentId = (id: unknown): id is string =>
  typeof id === "string" && commentId.test(id) && !(id in Object.prototype);

const FORBIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
const EVERY_FORBIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

function cleanText(text: string, keepLines: boolean): string {
  const lines = text.includes("\r") ? text.replace(/\r\n?/g, "\n") : text;
  const allowed = FORBIDDEN.test(lines) ? lines.replace(EVERY_FORBIDDEN, "") : lines;
  const oneLine = keepLines || !allowed.includes("\n") ? allowed : allowed.replace(/\n/g, " ");
  return wellFormed(oneLine);
}

export function cleanAlt(alt: unknown): string | null {
  if (typeof alt !== "string") return null;
  const text = cleanText(alt, false).trim();
  return text === "" ? null : [...text].slice(0, LONGEST_ALT).join("");
}

function wholeNumber(value: unknown, low: number, high: number): number | null {
  const number = Math.round(Number(value));
  return Number.isFinite(number) && value !== null && number >= low ? Math.min(number, high) : null;
}

export function pictureSize(
  width: unknown,
  height: unknown,
): { width: number; height: number } | null {
  const [w, h] = [Number(width), Number(height)];
  if (!(w >= 1 && h >= 1) || !Number.isFinite(w * h)) return null;
  const by = Math.min(1, LARGEST_PICTURE / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * by)), height: Math.max(1, Math.round(h * by)) };
}

type Attributes = Record<string, unknown>;

function given(attributes: Attributes): { attrs?: Attributes } {
  const entries = Object.entries(attributes).filter(([, value]) => value != null);
  return entries.length > 0 ? { attrs: Object.fromEntries(entries) } : {};
}

const oneOf = <T extends string>(allowed: readonly T[], value: unknown): T | null =>
  allowed.find((candidate) => candidate === value) ?? null;

function markJson(mark: Mark): { type: string; attrs?: Attributes } | null {
  const type = mark.type.name;
  switch (type) {
    case "link": {
      const href = storedHref(mark.attrs["href"]);
      return href ? { type, attrs: { href } } : null;
    }
    case "textColor":
    case "highlight": {
      const color = mark.attrs["color"] as unknown;
      return isHexColor(color) ? { type, attrs: { color } } : null;
    }
    case "comment": {
      const id = mark.attrs["id"] as unknown;
      return isCommentId(id) ? { type, attrs: { id } } : null;
    }
    default:
      return { type };
  }
}

function inlineJson(parent: Node): JSONContent[] {
  const out: JSONContent[] = [];
  const isCode = parent.type.name === "codeBlock";
  parent.forEach((node) => {
    if (!node.isText) return out.push({ type: node.type.name });
    const text = cleanText(node.text ?? "", isCode);
    if (text === "") return undefined;
    const marks = isCode ? [] : node.marks.map(markJson).filter((mark) => mark !== null);
    const last = out.at(-1);
    if (last?.text !== undefined && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) {
      last.text += text;
      return undefined;
    }
    return out.push({ type: "text", text, ...(marks.length > 0 ? { marks } : {}) });
  });
  return out;
}

const emptyParagraph = (): JSONContent => ({ type: "paragraph" });

function blocksJson(parent: Node): JSONContent[] {
  const out: JSONContent[] = [];
  parent.forEach((node) => {
    const json = blockJson(node);
    if (json) out.push(json);
  });
  if (parent.type.name === "listItem" && out[0]?.type !== "paragraph") {
    out.unshift(emptyParagraph());
  }
  return out.length > 0 ? out : [emptyParagraph()];
}

const spansOf = (cell: Node) => ({
  colspan: Math.max(1, Number(cell.attrs["colspan"]) || 1),
  rowspan: Math.max(1, Number(cell.attrs["rowspan"]) || 1),
});

function columnWidths(cell: Node, colspan: number): number[] | null {
  const widths = cell.attrs["colwidth"] as unknown;
  if (!Array.isArray(widths)) return null;
  const all = Array.from({ length: colspan }, (_, i) => wholeNumber(widths[i], 0, WIDEST_COLUMN));
  return all.some((one) => one) ? all.map((one) => one ?? 0) : null;
}

const cells = new WeakMap<Node, JSONContent>();

function cellJson(cell: Node, colspan: number, rowspan: number): JSONContent {
  const known = cells.get(cell);
  const own = spansOf(cell);
  const isWhole = own.colspan === colspan && own.rowspan === rowspan;
  if (known && isWhole) return known;
  const background = cell.attrs["background"] as unknown;
  const json = {
    type: cell.type.name,
    ...given({
      colspan: colspan > 1 ? colspan : null,
      rowspan: rowspan > 1 ? rowspan : null,
      colwidth: columnWidths(cell, colspan),
      background: isHexColor(background) ? background : null,
    }),
    content: blocksJson(cell),
  };
  if (isWhole) cells.set(cell, json);
  return json;
}

function isRegular(table: Node): boolean {
  const map = TableMap.get(table);
  if (map.problems || map.width > MOST_COLUMNS || map.width === 0) return false;
  for (let i = 0; i < table.childCount; i++) if (table.child(i).childCount === 0) return false;
  return true;
}

function tableJson(table: Node): JSONContent | null {
  const rows: JSONContent[] = [];
  if (isRegular(table)) {
    table.forEach((row) => {
      const content: JSONContent[] = [];
      row.forEach((cell) => {
        const { colspan, rowspan } = spansOf(cell);
        content.push(cellJson(cell, colspan, rowspan));
      });
      rows.push({ type: "tableRow", content });
    });
  } else {
    const source: Node[][] = [];
    table.forEach((row) => {
      source.push(Array.from({ length: row.childCount }, (_, i) => row.child(i)));
    });
    for (const row of regularGrid(source, spansOf)) {
      const content = row.map(({ cell, colspan, rowspan }) =>
        cell
          ? cellJson(cell, colspan, rowspan)
          : { type: "tableCell", content: [emptyParagraph()] },
      );
      rows.push({ type: "tableRow", content });
    }
  }
  return rows.length > 0 ? { type: "table", content: rows } : null;
}

const blocks = new WeakMap<Node, JSONContent>();

function withContent(json: JSONContent, content: JSONContent[]): JSONContent {
  return content.length > 0 ? { ...json, content } : json;
}

function freshBlockJson(node: Node): JSONContent | null {
  const type = node.type.name;
  const { attrs } = node;
  switch (type) {
    case "paragraph":
    case "heading": {
      const level = type === "heading" ? (wholeNumber(attrs["level"], 1, 6) ?? 1) : null;
      const textAlign = oneOf(alignments, attrs["textAlign"]);
      return withContent({ type, ...given({ level, textAlign }) }, inlineJson(node));
    }
    case "codeBlock":
      return withContent({ type }, inlineJson(node));
    case "orderedList": {
      const start = wholeNumber(attrs["start"], 0, LAST_LIST_NUMBER);
      const numbering = oneOf(numberings, attrs["numbering"]);
      return {
        type,
        ...given({ start: start === 1 ? null : start, numbering }),
        content: blocksJson(node),
      };
    }
    case "horizontalRule":
      return { type };
    case "image": {
      const { name, alt, width, height } = attrs as Attributes;
      if (!isPictureName(name)) return null;
      return { type, ...given({ name, alt: cleanAlt(alt), ...pictureSize(width, height) }) };
    }
    case "table":
      return tableJson(node);
    default:
      return { type, content: blocksJson(node) };
  }
}

function blockJson(node: Node): JSONContent | null {
  const known = blocks.get(node);
  if (known) return known;
  const json = freshBlockJson(node);
  if (json) blocks.set(node, json);
  return json;
}

export function storedFrom(doc: Node): StoredDocument {
  return { schema: 1, doc: { type: "doc", content: blocksJson(doc) } };
}

export function openStored(schema: Schema, stored: StoredDocument): Node {
  const doc = schema.nodeFromJSON(stored.doc);
  doc.check();
  return doc;
}

export const emptyDocument = (): StoredDocument => ({
  schema: 1,
  doc: { type: "doc", content: [emptyParagraph()] },
});
