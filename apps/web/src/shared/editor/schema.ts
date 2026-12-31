import {
  Extension,
  InputRule,
  Mark,
  markInputRule,
  mergeAttributes,
  Node,
  type AnyExtension,
  type Attributes,
  type MarkConfig,
  type NodeConfig,
} from "@tiptap/core";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import {
  BulletList,
  ListItem,
  OrderedList,
  TaskItem,
  TaskList,
  type TaskItemOptions,
} from "@tiptap/extension-list";
import { StarterKit } from "@tiptap/starter-kit";

import { mention, type MentionOptions } from "@/shared/editor/mention";
import { calloutKinds, type CalloutKind } from "@/shared/lib/markdown-blocks";
import { headingClass, headingTag, markdownClass } from "@/shared/lib/markdown-classes";
import { safeUrl } from "@/shared/lib/safe-markdown-url";
import { cn } from "@/shared/lib/utils";

const HEADING_OFFSET = 1;
const webAddress = /^(?:https?:\/\/|www\.)/i;
type Level = 1 | 2 | 3 | 4 | 5 | 6;
const levels: readonly Level[] = [1, 2, 3, 4, 5, 6];

const headingChanges: Partial<NodeConfig> = {
  parseHTML: () =>
    levels.map((level) => ({
      tag: `h${level}`,
      getAttrs: (element) => {
        const own = Number((element as HTMLElement).getAttribute("data-level"));
        return { level: levels.find((l) => l === own) ?? level };
      },
    })),
  renderHTML({ node, HTMLAttributes }) {
    const level = node.attrs.level as Level;
    return [
      headingTag(level, HEADING_OFFSET),
      mergeAttributes(HTMLAttributes, {
        class: headingClass(level, HEADING_OFFSET),
        "data-level": level,
      }),
      0,
    ];
  },
};

const codeBlockChanges: Partial<NodeConfig> = {
  addAttributes() {
    return {
      ...(this.parent?.() as Attributes),
      meta: { default: null, rendered: false },
    };
  },
};

const hardBreakChanges: Partial<NodeConfig> = {
  addKeyboardShortcuts() {
    return { "Shift-Enter": () => this.editor.commands.setHardBreak() };
  },
};

function typedMark(finders: readonly RegExp[]): Partial<MarkConfig> {
  return {
    addInputRules() {
      return finders.map((find) => markInputRule({ find, type: this.type }));
    },
    addPasteRules: () => [],
  };
}

const boldChanges = typedMark([
  /(?:^|\s)\*\*(?![\s*])([^*]*[^\s*])\*\*$/,
  /(?:^|\s)__(?![\s_])([^_]*[^\s_])__$/,
]);
const italicChanges = typedMark([
  /(?:^|\s)\*(?![\s*])([^*]*[^\s*])\*$/,
  /(?:^|\s)_(?![\s_])([^_]*[^\s_])_$/,
]);
const strikeChanges = typedMark([/(?:^|\s)~~(?![\s~])([^~]*[^\s~])~~$/]);

const linkRel = "noopener noreferrer nofollow ugc";
const ownLinkAttributes = { target: null, rel: linkRel, class: markdownClass.link };

const linkChanges: Partial<MarkConfig> = {
  addAttributes() {
    return {
      ...(this.parent?.() as Attributes),
      ...Object.fromEntries(
        Object.entries(ownLinkAttributes).map(([name, value]) => [
          name,
          { default: value, parseHTML: () => value },
        ]),
      ),
    };
  },
};

function adjusted(extension: AnyExtension): AnyExtension {
  switch (extension.name) {
    case "heading":
      return (extension as Node).extend(headingChanges);
    case "codeBlock":
      return (extension as Node).extend(codeBlockChanges);
    case "hardBreak":
      return (extension as Node).extend(hardBreakChanges);
    case "code":
      return (extension as Mark).extend({ excludes: "" });
    case "bold":
      return (extension as Mark).extend(boldChanges);
    case "italic":
      return (extension as Mark).extend(italicChanges);
    case "strike":
      return (extension as Mark).extend(strikeChanges);
    case "link":
      return (extension as Mark).extend(linkChanges);
    default:
      return extension;
  }
}

export const proseKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map(adjusted);
  },
}).configure({
  bulletList: false,
  orderedList: false,
  listItem: false,
  underline: false,
  trailingNode: false,
  paragraph: { HTMLAttributes: { class: markdownClass.paragraph } },
  blockquote: { HTMLAttributes: { class: markdownClass.blockquote } },
  horizontalRule: { HTMLAttributes: { class: markdownClass.rule } },
  code: { HTMLAttributes: { class: markdownClass.code } },
  codeBlock: { HTMLAttributes: { class: markdownClass.codeBlock } },
  dropcursor: { class: "bg-primary", color: false, width: 2 },
  link: {
    openOnClick: false,
    defaultProtocol: "https",
    isAllowedUri: (url) => safeUrl(url) !== "",
    shouldAutoLink: (url) => webAddress.test(url),
    HTMLAttributes: ownLinkAttributes,
  },
});

const looseAttribute = {
  loose: {
    default: false,
    parseHTML: (element: HTMLElement) =>
      element.hasAttribute("data-loose") || element.querySelector(":scope > li > p") !== null,
    renderHTML: ({ loose }: Record<string, unknown>) => (loose ? { "data-loose": "" } : {}),
  },
};

const bulletList = BulletList.extend({
  addAttributes: () => looseAttribute,
}).configure({ HTMLAttributes: { class: markdownClass.bulletList } });

const orderedList = OrderedList.extend({
  addAttributes: () => ({
    start: {
      default: 1,
      parseHTML: (element: HTMLElement) => {
        const start = Number.parseInt(element.getAttribute("start") ?? "", 10);
        return Number.isInteger(start) && start >= 0 && start < 1e9 ? start : 1;
      },
      renderHTML: ({ start }: Record<string, unknown>) => (start === 1 ? {} : { start }),
    },
    ...looseAttribute,
  }),
}).configure({ HTMLAttributes: { class: markdownClass.orderedList } });

const listItem = ListItem.configure({ HTMLAttributes: { class: markdownClass.listItem } });

const taskList = TaskList.extend({ addAttributes: () => looseAttribute }).configure({
  HTMLAttributes: { class: cn(markdownClass.bulletList, markdownClass.taskList) },
});

const pastedTaskItem = {
  tag: "li",
  priority: 60,
  getAttrs: (element: HTMLElement) => {
    const box = element.querySelector(
      ":scope > input[type='checkbox'], :scope > p > input[type='checkbox']",
    );
    return box ? { checked: box.hasAttribute("checked") } : false;
  },
};

const taskItem = (a11y: NonNullable<TaskItemOptions["a11y"]>) =>
  TaskItem.extend({
    parseHTML() {
      return [...(this.parent?.() ?? []), pastedTaskItem];
    },
  }).configure({ nested: true, HTMLAttributes: { class: markdownClass.taskItem }, a11y });

const callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes: () => ({
    kind: {
      default: "note" satisfies CalloutKind,
      parseHTML: (element: HTMLElement) =>
        calloutKinds.find((kind) => kind === element.getAttribute("data-callout")) ?? "note",
      renderHTML: ({ kind }: Record<string, unknown>) => ({ "data-callout": kind }),
    },
  }),
  parseHTML: () => [
    { tag: "aside[data-callout]", contentElement: (element) => calloutBody(element) },
  ],
  renderHTML: ({ HTMLAttributes }) => [
    "aside",
    mergeAttributes(HTMLAttributes, { class: markdownClass.callout }),
    ["div", { class: markdownClass.calloutBody, "data-callout-body": "" }, 0],
  ],
});

function calloutBody(element: globalThis.Node): HTMLElement {
  const aside = element as HTMLElement;
  return aside.querySelector<HTMLElement>(":scope > div") ?? aside;
}

const softBreak = Mark.create({
  name: "softBreak",
  inclusive: false,
  excludes: "",
  parseHTML: () => [{ tag: "span[data-soft-break]" }],
  renderHTML: () => ["span", { "data-soft-break": "" }, 0],
});

const bulletToTask = new InputRule({
  find: /^\[([ xX]?)\]\s$/,
  handler: ({ range, match, chain, state }) => {
    const $from = state.doc.resolve(range.from);
    if ($from.node(-2)?.type.name !== "bulletList") return null;
    chain()
      .deleteRange(range)
      .toggleTaskList()
      .updateAttributes("taskItem", { checked: /x/i.test(match[1] ?? "") })
      .run();
    return undefined;
  },
});

const taskShortcut = Extension.create({
  name: "taskShortcut",
  priority: 200,
  addInputRules: () => [bulletToTask],
});

export type SchemaLabels = {
  taskCheckbox: string;
  openToggle: string;
  closeToggle: string;
};

export type SchemaViews = { callout?: NodeConfig["addNodeView"] };

const compactKit = proseKit.configure({
  heading: false,
  blockquote: false,
  codeBlock: false,
  horizontalRule: false,
});

export type BlockSet = "full" | "compact";

export function compactExtensions() {
  return [compactKit, bulletList, orderedList, listItem, softBreak];
}

export function mentionExtension(options: MentionOptions) {
  return mention.configure(options);
}

export function editorExtensions(labels: SchemaLabels, views: SchemaViews = {}) {
  return [
    proseKit,
    bulletList,
    orderedList,
    listItem,
    taskList,
    taskItem({ checkboxLabel: (node) => node.firstChild?.textContent || labels.taskCheckbox }),
    taskShortcut,
    softBreak,
    views.callout ? callout.extend({ addNodeView: views.callout }) : callout,
    Details.configure({
      persist: false,
      HTMLAttributes: { class: markdownClass.toggle },
      renderToggleButton: ({ element, isOpen }) => {
        element.setAttribute("aria-label", isOpen ? labels.closeToggle : labels.openToggle);
        element.setAttribute("aria-expanded", String(isOpen));
      },
    }),
    DetailsSummary.extend({ marks: "" }),
    DetailsContent.configure({ HTMLAttributes: { class: markdownClass.toggleContent } }),
  ];
}
