import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion, type SuggestionProps } from "@tiptap/suggestion";

import type { InsertGroup, InsertItem } from "@/features/tasks/description/insert-items";

export type SlashState = {
  groups: InsertGroup[];
  active: string | undefined;
  pick: (item: InsertItem) => void;
};

export type SlashStore = {
  get: () => SlashState | null;
  set: (state: SlashState | null) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createSlashStore(): SlashStore {
  let state: SlashState | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set: (next) => {
      state = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const slashKey = new PluginKey("descriptionInsert");
const plainTextBlocks = new Set(["codeBlock", "detailsSummary"]);
const itemsOf = (groups: readonly InsertGroup[]) => groups.flatMap((group) => group.items);

export function slashCommand({
  store,
  element,
  container,
  find,
}: {
  store: SlashStore;
  element: HTMLElement;
  container: HTMLElement;
  find: (query: string) => InsertGroup[];
}) {
  return Extension.create({
    name: "descriptionInsert",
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
          render: () => {
            let unmount: (() => void) | undefined;
            const show = (props: SuggestionProps<InsertGroup, InsertItem>) => {
              const items = itemsOf(props.items);
              const current = store.get()?.active;
              store.set({
                groups: props.items,
                active: items.some((i) => i.id === current) ? current : items[0]?.id,
                pick: (item) => props.command(item),
              });
            };
            return {
              onStart: (props) => {
                store.set(null);
                show(props);
                unmount = props.mount(element);
              },
              onUpdate: show,
              onExit: () => {
                unmount?.();
                unmount = undefined;
                store.set(null);
              },
              onKeyDown: ({ event }) => {
                const state = store.get();
                if (!state) return false;
                const items = itemsOf(state.groups);
                const index = items.findIndex((i) => i.id === state.active);
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  const step = event.key === "ArrowDown" ? 1 : -1;
                  const next = items[(index + step + items.length) % items.length];
                  store.set({ ...state, active: next?.id });
                  return true;
                }
                if (event.key === "Enter" || event.key === "Tab") {
                  const item = items[index];
                  if (item) state.pick(item);
                  return item !== undefined;
                }
                if (event.key === "Escape") event.stopPropagation();
                return false;
              },
            };
          },
        }),
      ];
    },
  });
}
