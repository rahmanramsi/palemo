import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ChainedCommands } from "@tiptap/core";
import {
  ChevronRightIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ListIcon,
  ListOrderedIcon,
  ListTodoIcon,
  MinusIcon,
  PilcrowIcon,
  SquareCodeIcon,
  TextQuoteIcon,
  type LucideIcon,
} from "lucide-react";

import { calloutLabels } from "@/shared/lib/callout-label";
import { calloutKinds } from "@/shared/lib/markdown-blocks";

export type InsertItem = {
  id: string;
  label: MessageDescriptor;
  icon: LucideIcon;
  keywords: string;
  run: (chain: ChainedCommands) => ChainedCommands;
};

export type InsertGroup = { id: string; label: MessageDescriptor; items: readonly InsertItem[] };

const heading = (level: 1 | 2 | 3, label: MessageDescriptor, icon: LucideIcon): InsertItem => ({
  id: `heading-${level}`,
  label,
  icon,
  keywords: `h${level} heading title judul`,
  run: (chain) => chain.setNode("heading", { level }),
});

export const insertGroups: readonly InsertGroup[] = [
  {
    id: "blocks",
    label: msg`Blocks`,
    items: [
      {
        id: "text",
        label: msg`Text`,
        icon: PilcrowIcon,
        keywords: "text paragraph teks paragraf",
        run: (chain) => chain.setParagraph(),
      },
      heading(1, msg`Heading 1`, Heading1Icon),
      heading(2, msg`Heading 2`, Heading2Icon),
      heading(3, msg`Heading 3`, Heading3Icon),
      {
        id: "bullet-list",
        label: msg`Bulleted list`,
        icon: ListIcon,
        keywords: "bullet list ul daftar poin",
        run: (chain) => chain.toggleBulletList(),
      },
      {
        id: "ordered-list",
        label: msg`Numbered list`,
        icon: ListOrderedIcon,
        keywords: "number ordered list ol daftar nomor",
        run: (chain) => chain.toggleOrderedList(),
      },
      {
        id: "task-list",
        label: msg`Checklist`,
        icon: ListTodoIcon,
        keywords: "todo task check list centang tugas",
        run: (chain) => chain.toggleTaskList(),
      },
      {
        id: "toggle",
        label: msg`Toggle`,
        icon: ChevronRightIcon,
        keywords: "toggle details collapse lipat",
        run: (chain) => chain.setDetails(),
      },
      {
        id: "quote",
        label: msg`Quote`,
        icon: TextQuoteIcon,
        keywords: "quote blockquote kutipan",
        run: (chain) => chain.setBlockquote(),
      },
      {
        id: "code",
        label: msg`Code block`,
        icon: SquareCodeIcon,
        keywords: "code pre kode",
        run: (chain) => chain.setCodeBlock(),
      },
      {
        id: "divider",
        label: msg`Divider`,
        icon: MinusIcon,
        keywords: "divider rule line garis pemisah hr",
        run: (chain) => chain.setHorizontalRule(),
      },
    ],
  },
  {
    id: "callouts",
    label: msg`Callout`,
    items: calloutKinds.map((kind) => ({
      id: `callout-${kind}`,
      label: calloutLabels[kind].label,
      icon: calloutLabels[kind].icon,
      keywords: `callout ${kind}`,
      run: (chain) => chain.wrapIn("callout", { kind }),
    })),
  },
];

export function matchingGroups(
  query: string,
  labelOf: (label: MessageDescriptor) => string,
): InsertGroup[] {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") return [...insertGroups];
  const startsAWord = (text: string) => ` ${text.toLocaleLowerCase()}`.includes(` ${needle}`);
  return insertGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        startsAWord(`${labelOf(item.label)} ${labelOf(group.label)} ${item.keywords}`),
      ),
    }))
    .filter((group) => group.items.length > 0);
}
