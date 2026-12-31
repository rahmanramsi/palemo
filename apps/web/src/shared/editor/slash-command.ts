import { Extension, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion, type SuggestionOptions } from "@tiptap/suggestion";

import type { InsertGroup, InsertItem } from "@/shared/editor/insert-items";
import { popupList, type PopupStore } from "@/shared/editor/popup-list";

const slashKey = new PluginKey("insertBlock");
const plainTextBlocks = new Set(["codeBlock", "detailsSummary"]);

type SlashItem = { id: string };
type SlashGroup<Item extends SlashItem> = { items: readonly Item[] };

export function slashMenu<Item extends SlashItem, Group extends SlashGroup<Item>>({
  store,
  element,
  container,
  find,
  pick,
  floatingUi,
  passKeysWhenEmpty,
}: {
  store: PopupStore<Group, Item>;
  element: HTMLElement;
  container: HTMLElement;
  find: (query: string, editor: Editor) => Group[];
  pick: (editor: Editor, range: Range, item: Item) => void;
  floatingUi?: NonNullable<SuggestionOptions["floatingUi"]>;
  passKeysWhenEmpty?: boolean;
}) {
  return Extension.create({
    name: "insertBlock",
    addProseMirrorPlugins() {
      return [
        Suggestion<Group, Item>({
          editor: this.editor,
          pluginKey: slashKey,
          char: "/",
          container,
          dismissOnOutsideClick: true,
          ...(floatingUi ? { floatingUi } : {}),
          items: ({ query, editor }) => find(query, editor),
          allow: ({ state, range }) =>
            !plainTextBlocks.has(state.doc.resolve(range.from).parent.type.name),
          command: ({ editor, range, props }) => pick(editor, range, props),
          render: popupList({
            store,
            element,
            optionsOf: (groups) => groups.flatMap((group) => group.items),
            ...(passKeysWhenEmpty ? { passKeysWhenEmpty } : {}),
          }),
        }),
      ];
    },
  });
}

export function slashCommand({
  store,
  element,
  container,
  find,
}: {
  store: PopupStore<InsertGroup, InsertItem>;
  element: HTMLElement;
  container: HTMLElement;
  find: (query: string) => InsertGroup[];
}) {
  return slashMenu<InsertItem, InsertGroup>({
    store,
    element,
    container,
    find,
    pick: (editor, range, item) => {
      item.run(editor.chain().focus().deleteRange(range)).run();
    },
  });
}
