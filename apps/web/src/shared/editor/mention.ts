import { mergeAttributes, Node } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion } from "@tiptap/suggestion";

import {
  isMentionId,
  mentionLabel,
  mentionQueryBefore,
  type MentionPerson,
} from "@/shared/editor/mention-tokens";
import { popupList, type PopupStore } from "@/shared/editor/popup-list";

export type MentionSource = {
  people: readonly MentionPerson[];
  search: (query: string, signal: AbortSignal) => Promise<readonly MentionPerson[]>;
  onPick?: ((person: MentionPerson) => void) | undefined;
};

export type MentionOptions = {
  nameOf: (id: string) => string | undefined;
  unknownName: string;
  suggest: {
    store: PopupStore<MentionPerson, MentionPerson>;
    element: HTMLElement;
    container: HTMLElement;
    search: MentionSource["search"];
    onPick: (person: MentionPerson) => void;
  } | null;
};

const mentionKey = new PluginKey("mention");
const searchDelayMs = 200;
const mentionClass = "font-bold";
const idOf = (attrs: Record<string, unknown>) => String(attrs["id"]);

export const mention = Node.create<MentionOptions>({
  name: "mention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  addOptions: () => ({ nameOf: () => undefined, unknownName: "", suggest: null }),
  addAttributes: () => ({
    id: {
      default: "",
      parseHTML: (element: HTMLElement) => element.dataset["mention"]?.toLowerCase(),
      renderHTML: (attrs: Record<string, unknown>) => ({ "data-mention": idOf(attrs) }),
    },
  }),
  parseHTML() {
    return [
      {
        tag: "span[data-mention]",
        getAttrs: (element) => {
          const id = element.dataset["mention"] ?? "";
          return isMentionId(id) && this.options.nameOf(id.toLowerCase()) !== undefined
            ? null
            : false;
        },
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { class: mentionClass }),
      mentionLabel(this.options.nameOf(idOf(node.attrs)) ?? this.options.unknownName),
    ];
  },
  renderText({ node }) {
    return mentionLabel(this.options.nameOf(idOf(node.attrs)) ?? this.options.unknownName);
  },
  addKeyboardShortcuts() {
    return {
      Backspace: () => {
        const { empty, $from } = this.editor.state.selection;
        const before = empty ? $from.nodeBefore : null;
        if (before?.type.name !== this.name) return false;
        return this.editor.commands.deleteRange({
          from: $from.pos - before.nodeSize,
          to: $from.pos,
        });
      },
    };
  },
  addProseMirrorPlugins() {
    const { suggest } = this.options;
    if (!suggest) return [];
    return [
      Suggestion<MentionPerson, MentionPerson>({
        editor: this.editor,
        pluginKey: mentionKey,
        container: suggest.container,
        debounce: searchDelayMs,
        dismissOnOutsideClick: true,
        findSuggestionMatch: ({ $position }) => {
          const { parent, parentOffset } = $position;
          const before = parent.textBetween(0, parentOffset, undefined, "\ufffc");
          const found = mentionQueryBefore(before);
          if (!found) return null;
          return {
            range: { from: $position.start() + found.start, to: $position.pos },
            query: found.query,
            text: `@${found.query}`,
          };
        },
        allow: ({ state, range }) => {
          const { code } = state.schema.marks;
          const inCodeBlock = state.doc.resolve(range.from).parent.type.spec.code === true;
          return !inCodeBlock && !(code && state.doc.rangeHasMark(range.from, range.to, code));
        },
        items: async ({ query, signal }) => {
          try {
            return [...(await suggest.search(query.trim(), signal))];
          } catch {
            return [];
          }
        },
        command: ({ editor, range, props: person }) => {
          suggest.onPick({ id: person.id, name: person.name });
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: "mention", attrs: { id: person.id.toLowerCase() } },
              { type: "text", text: " " },
            ])
            .run();
        },
        render: popupList({
          store: suggest.store,
          element: suggest.element,
          optionsOf: (people) => people,
          whileLoading: (people, query) => {
            const needle = query.trim().toLocaleLowerCase();
            return people.filter(({ name }) => name.toLocaleLowerCase().includes(needle));
          },
          passKeysWhenEmpty: true,
        }),
      }),
    ];
  },
});
