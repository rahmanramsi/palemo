import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion } from "@tiptap/suggestion";

import type { InsertGroup, InsertItem } from "@/shared/editor/insert-items";
import { popupList, type PopupStore } from "@/shared/editor/popup-list";

const slashKey = new PluginKey("insertBlock");
const plainTextBlocks = new Set(["codeBlock", "detailsSummary"]);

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
  return Extension.create({
    name: "insertBlock",
    addProseMirrorPlugins() {
      return [
        Suggestion<InsertGroup, InsertItem>({
          editor: this.editor,
          pluginKey: slashKey,
          char: "/",
          container,
          dismissOnOutsideClick: true,
          items: ({ query }) => find(query),
          allow: ({ state, range }) =>
            !plainTextBlocks.has(state.doc.resolve(range.from).parent.type.name),
          command: ({ editor, range, props }) => {
            props.run(editor.chain().focus().deleteRange(range)).run();
          },
          render: popupList({
            store,
            element,
            optionsOf: (groups) => groups.flatMap((group) => group.items),
          }),
        }),
      ];
    },
  });
}
