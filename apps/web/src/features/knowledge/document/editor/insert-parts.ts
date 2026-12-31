import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { Editor } from "@tiptap/core";
import { isInTable } from "@tiptap/pm/tables";
import {
  ArrowDownToLineIcon,
  ArrowLeftToLineIcon,
  ArrowRightToLineIcon,
  ArrowUpToLineIcon,
  CodeXmlIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ImageIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  TableIcon,
  QuoteIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react";

import { hooksOf } from "@/features/knowledge/document/editor/editor-hooks";
import { insertBlocks, lineAfter } from "@/features/knowledge/document/editor/insert-blocks";
import { canAddPictures } from "@/features/knowledge/document/editor/pictures";
import {
  editTable,
  insertTable,
  type TableChange,
} from "@/features/knowledge/document/editor/table-commands";

export type InsertPart = {
  id: string;
  label: MessageDescriptor;
  icon: LucideIcon;
  keywords: string;
  run: (editor: Editor) => void;
};
export type InsertPartGroup = { id: string; items: readonly InsertPart[] };

const DEFAULT_TABLE = { rows: 3, columns: 3 };

const heading = (
  level: 1 | 2 | 3,
  label: MessageDescriptor,
  icon: LucideIcon,
  keywords: string,
): InsertPart => ({
  id: `heading-${level}`,
  label,
  icon,
  keywords: `h${level} heading judul ${keywords}`,
  run: (editor) => editor.chain().focus().setHeading({ level }).run(),
});

export function insertDivider(editor: Editor) {
  const { tr, schema } = editor.state;
  const rule = schema.node("horizontalRule");
  lineAfter(tr, insertBlocks(tr, [rule]) + rule.nodeSize);
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

const table: InsertPart = {
  id: "table",
  label: msg`Table`,
  icon: TableIcon,
  keywords: "table tabel grid",
  run: (editor) => {
    const choose = hooksOf(editor).chooseTableSize;
    if (choose) choose();
    else insertTable(editor, DEFAULT_TABLE.rows, DEFAULT_TABLE.columns);
  },
};

const picture: InsertPart = {
  id: "image",
  label: msg`Image`,
  icon: ImageIcon,
  keywords: "image picture photo gambar foto",
  run: (editor) => hooksOf(editor).choosePicture?.(),
};

const headings: InsertPartGroup = {
  id: "headings",
  items: [
    heading(1, msg`Large heading`, Heading1Icon, "besar"),
    heading(2, msg`Medium heading`, Heading2Icon, "sedang"),
    heading(3, msg`Small heading`, Heading3Icon, "kecil"),
  ],
};

const lists: InsertPartGroup = {
  id: "lists",
  items: [
    {
      id: "bullet-list",
      label: msg`Bulleted list`,
      icon: ListIcon,
      keywords: "bullet list ul daftar poin",
      run: (editor) => editor.chain().focus().toggleBulletList().run(),
    },
    {
      id: "ordered-list",
      label: msg`Numbered list`,
      icon: ListOrderedIcon,
      keywords: "number ordered list ol daftar nomor",
      run: (editor) => editor.chain().focus().toggleOrderedList().run(),
    },
  ],
};

const blocks: readonly InsertPart[] = [
  {
    id: "divider",
    label: msg`Divider`,
    icon: MinusIcon,
    keywords: "divider rule line garis pemisah hr",
    run: insertDivider,
  },
  {
    id: "quote",
    label: msg`Quote`,
    icon: QuoteIcon,
    keywords: "quote blockquote kutipan",
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: "code",
    label: msg`Code block`,
    icon: CodeXmlIcon,
    keywords: "code pre kode blok",
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
];

const change = (
  id: TableChange,
  label: MessageDescriptor,
  icon: LucideIcon,
  keywords: string,
): InsertPart => ({ id, label, icon, keywords, run: (editor) => void editTable(editor, id) });

export const rowChanges: readonly InsertPart[] = [
  change("above", msg`Insert row above`, ArrowUpToLineIcon, "row baris atas"),
  change("below", msg`Insert row below`, ArrowDownToLineIcon, "row baris bawah"),
  change("row", msg`Delete row`, Trash2Icon, "row baris hapus"),
];
export const columnChanges: readonly InsertPart[] = [
  change("left", msg`Insert column left`, ArrowLeftToLineIcon, "column kolom kiri"),
  change("right", msg`Insert column right`, ArrowRightToLineIcon, "column kolom kanan"),
  change("column", msg`Delete column`, Trash2Icon, "column kolom hapus"),
];
export const tableRemoval = change("table", msg`Delete table`, Trash2Icon, "table tabel hapus");

const inserts = [...rowChanges, ...columnChanges].filter(
  ({ id }) => id !== "row" && id !== "column",
);
const removals = [...rowChanges, ...columnChanges, tableRemoval].filter(
  (part) => !inserts.includes(part),
);

export const slashParts = (editor: Editor): InsertPartGroup[] => {
  const inTable = isInTable(editor.state);
  const special = [...(inTable ? [] : [table]), ...(canAddPictures(editor) ? [picture] : [])];
  const changes = [
    { id: "table-inserts", items: inserts },
    { id: "table-removals", items: removals },
  ];
  return [
    ...(inTable ? changes : []),
    headings,
    lists,
    { id: "blocks", items: [...special, ...blocks] },
  ];
};

export const menuParts = (withPictures: boolean): InsertPartGroup[] => [
  headings,
  lists,
  { id: "blocks", items: [table, ...(withPictures ? [picture] : []), ...blocks] },
];

export function matchingParts(
  groups: readonly InsertPartGroup[],
  query: string,
  labelOf: (label: MessageDescriptor) => string,
): InsertPartGroup[] {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") return [...groups];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        ` ${labelOf(item.label)} ${item.keywords}`.toLocaleLowerCase().includes(` ${needle}`),
      ),
    }))
    .filter((group) => group.items.length > 0);
}
