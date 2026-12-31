import {
  mergeAttributes,
  Node,
  Mark,
  type AnyExtension,
  type MarkConfig,
  type NodeConfig,
} from "@tiptap/core";
import { BulletList, ListItem, OrderedList } from "@tiptap/extension-list";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";

import {
  alignments,
  isCommentId,
  numberings,
} from "@/features/knowledge/document/editor/canonical";
import { hexOf, inkOf, isHexColor, surfaceOf } from "@/features/knowledge/document/editor/colors";
import { storedHref } from "@/features/knowledge/document/editor/link-address";
import {
  pictureNode,
  type PictureOptions,
} from "@/features/knowledge/document/editor/picture-node";
import { tableView } from "@/features/knowledge/document/editor/table-view";
import { proseKit } from "@/shared/editor/schema";
import { headingTag } from "@/shared/lib/markdown-classes";

const HEADING_OFFSET = 1;

const alignment = {
  textAlign: {
    default: null,
    parseHTML: (element: HTMLElement) => {
      const align = element.getAttribute("data-align") ?? "";
      return alignments.find((one) => one === align) ?? null;
    },
    renderHTML: ({ textAlign }: Record<string, unknown>) =>
      textAlign ? { "data-align": textAlign } : {},
  },
};

const headingConfig: Partial<NodeConfig> = {
  addAttributes() {
    return { ...this.parent?.(), ...alignment };
  },
  renderHTML: ({ node, HTMLAttributes }) => [
    headingTag(node.attrs["level"] as number, HEADING_OFFSET),
    mergeAttributes(HTMLAttributes, { "data-level": node.attrs["level"] as number }),
    0,
  ],
};

const linkConfig: Partial<MarkConfig> = {
  inclusive: false,
  addAttributes: () => ({
    href: {
      default: null,
      parseHTML: (element: HTMLElement) => storedHref(element.getAttribute("href")),
    },
  }),
};

function adjusted(extension: AnyExtension): AnyExtension {
  switch (extension.name) {
    case "heading":
      return (extension as Node).extend(headingConfig);
    case "paragraph":
      return (extension as Node).extend({ addAttributes: () => alignment });
    case "codeBlock":
      return (extension as Node).extend({ addAttributes: () => ({}) });
    case "link":
      return (extension as Mark).extend(linkConfig);
    default:
      return extension;
  }
}

const noClass = { HTMLAttributes: { class: null } };

const kit = proseKit
  .extend({
    addExtensions() {
      return (this.parent?.() ?? []).map(adjusted);
    },
  })
  .configure({
    document: false,
    underline: {},
    paragraph: noClass,
    blockquote: noClass,
    horizontalRule: noClass,
    code: noClass,
    codeBlock: noClass,
    link: {
      isAllowedUri: (url) => storedHref(url) !== null,
      HTMLAttributes: { class: null, target: null, rel: "noopener noreferrer nofollow ugc" },
    },
  });

const documentNode = Node.create({
  name: "doc",
  topNode: true,
  content: "(block | table)+",
});

const orderedList = OrderedList.extend({
  addAttributes: () => ({
    start: {
      default: 1,
      parseHTML: (element: HTMLElement) => {
        const start = Number.parseInt(element.getAttribute("start") ?? "", 10);
        return start >= 0 && start < 1e9 ? start : 1;
      },
      renderHTML: ({ start }: Record<string, unknown>) => (start === 1 ? {} : { start }),
    },
    numbering: {
      default: null,
      parseHTML: (element: HTMLElement) =>
        numberings.find((one) => one === element.getAttribute("data-numbering")) ?? null,
      renderHTML: ({ numbering }: Record<string, unknown>) =>
        numbering ? { "data-numbering": numbering } : {},
    },
  }),
});

const onOff = (name: string, tag: string) =>
  Mark.create({
    name,
    excludes: name === "subscript" ? "subscript superscript" : "superscript subscript",
    parseHTML: () => [{ tag }],
    renderHTML: () => [tag, 0],
  });

const colorAttribute = {
  color: {
    default: null,
    parseHTML: (element: HTMLElement) => hexOf(element.getAttribute("data-color")),
    rendered: false,
  },
};

const withColor = (element: HTMLElement) =>
  hexOf(element.getAttribute("data-color")) ? null : (false as const);

export const highlight = Mark.create({
  name: "highlight",
  priority: 950,
  addAttributes: () => colorAttribute,
  parseHTML: () => [{ tag: "mark[data-color]", getAttrs: withColor }],
  renderHTML: ({ mark }) => {
    const color = mark.attrs["color"] as unknown;
    if (!isHexColor(color)) return ["mark", 0];
    const { kind, text } = surfaceOf(color);
    const style = `--fill:${color};--fill-text:${text}`;
    return ["mark", { "data-color": color, "data-surface": kind, style }, 0];
  },
});

export const textColor = Mark.create({
  name: "textColor",
  priority: 940,
  addAttributes: () => colorAttribute,
  parseHTML: () => [{ tag: "span[data-color]", getAttrs: withColor }],
  renderHTML: ({ mark }) => {
    const color = mark.attrs["color"] as unknown;
    if (!isHexColor(color)) return ["span", 0];
    const { onLight, onDark } = inkOf(color);
    return ["span", { "data-color": color, style: `--ink:${onLight};--ink-dark:${onDark}` }, 0];
  },
});

const span = (name: "colspan" | "rowspan") => ({
  default: 1,
  parseHTML: (element: HTMLElement) =>
    Math.max(1, Number.parseInt(element.getAttribute(name) ?? "1", 10) || 1),
  renderHTML: (attributes: Record<string, unknown>) =>
    Number(attributes[name]) > 1 ? { [name]: attributes[name] } : {},
});

const cellAttributes = () => ({
  colspan: span("colspan"),
  rowspan: span("rowspan"),
  colwidth: {
    default: null,
    parseHTML: (element: HTMLElement) => {
      const widths = element.getAttribute("data-colwidth")?.split(",").map(Number);
      const colspan = Math.max(1, Number(element.getAttribute("colspan")) || 1);
      return widths?.length === colspan && widths.every((one) => one >= 0) ? widths : null;
    },
    renderHTML: ({ colwidth }: Record<string, unknown>) =>
      Array.isArray(colwidth) ? { "data-colwidth": colwidth.join(",") } : {},
  },
  background: {
    default: null,
    parseHTML: (element: HTMLElement) => hexOf(element.getAttribute("data-background")),
    renderHTML: ({ background }: Record<string, unknown>) => {
      if (!isHexColor(background)) return {};
      const { kind, text, darkFill } = surfaceOf(background);
      return {
        "data-background": background,
        "data-surface": kind,
        style: `--fill:${background};--fill-text:${text};--fill-dark:${darkFill}`,
      };
    },
  },
});

const cellRules = (tag: "td" | "th") => () => [{ tag }];
const tables = [
  Table.extend({ group: "", content: "tableRow+", addNodeView: () => tableView }),
  TableRow,
  TableCell.extend({ addAttributes: cellAttributes, parseHTML: cellRules("td") }),
  TableHeader.extend({ addAttributes: cellAttributes, parseHTML: cellRules("th") }),
];

export const commentMark = (documentId: string) =>
  Mark.create({
    name: "comment",
    priority: 1100,
    inclusive: false,
    keepOnSplit: false,
    excludes: "",
    addAttributes: () => ({
      id: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-comment"),
        renderHTML: ({ id }: Record<string, unknown>) => ({ "data-comment": id }),
      },
    }),
    parseHTML: () => [
      {
        tag: "span[data-comment]",
        getAttrs: (element) =>
          element.getAttribute("data-document") === documentId &&
          isCommentId(element.getAttribute("data-comment"))
            ? null
            : false,
      },
    ],
    renderHTML: ({ HTMLAttributes }) => [
      "span",
      mergeAttributes(HTMLAttributes, { "data-document": documentId }),
      0,
    ],
  });

export type SchemaOptions = PictureOptions & { comment?: AnyExtension };

export function documentExtensions(options: SchemaOptions): AnyExtension[] {
  return [
    documentNode,
    kit,
    BulletList,
    orderedList,
    ListItem,
    pictureNode(options),
    ...tables,
    onOff("subscript", "sub"),
    onOff("superscript", "sup"),
    highlight,
    textColor,
    options.comment ?? commentMark(options.documentId),
  ];
}
