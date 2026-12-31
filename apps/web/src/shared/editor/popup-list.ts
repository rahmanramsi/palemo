import type { SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";

export type PopupState<Entry, Option> = {
  entries: readonly Entry[];
  active: string | undefined;
  pick: (option: Option) => void;
};

export type PopupStore<Entry, Option> = {
  get: () => PopupState<Entry, Option> | null;
  set: (state: PopupState<Entry, Option> | null) => void;
  subscribe: (listener: () => void) => () => void;
};

export const optionId = (menuId: string, itemId: string) => `${menuId}-${itemId}`;

export function createPopupElement(): HTMLElement {
  const element = document.createElement("div");
  element.className = "z-40";
  return element;
}

export function createPopupStore<Entry, Option>(): PopupStore<Entry, Option> {
  let state: PopupState<Entry, Option> | null = null;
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

export function popupList<Entry, Option extends { id: string }>({
  store,
  element,
  optionsOf,
  whileLoading,
  passKeysWhenEmpty = false,
}: {
  store: PopupStore<Entry, Option>;
  element: HTMLElement;
  optionsOf: (entries: readonly Entry[]) => readonly Option[];
  whileLoading?: (entries: readonly Entry[], query: string) => readonly Entry[];
  passKeysWhenEmpty?: boolean;
}): NonNullable<SuggestionOptions<Entry, Option>["render"]> {
  return () => {
    let unmount: (() => void) | undefined;
    const show = (props: SuggestionProps<Entry, Option>) => {
      const previous = store.get();
      const entries =
        props.loading && whileLoading
          ? whileLoading(previous?.entries ?? [], props.query)
          : props.items;
      const options = optionsOf(entries);
      store.set({
        entries,
        active: options.some((option) => option.id === previous?.active)
          ? previous?.active
          : options[0]?.id,
        pick: (option) => props.command(option),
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
        const options = optionsOf(state.entries);
        if (passKeysWhenEmpty && (options.length === 0 || event.metaKey || event.ctrlKey)) {
          return false;
        }
        const index = options.findIndex((option) => option.id === state.active);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          const step = event.key === "ArrowDown" ? 1 : -1;
          const next = options[(index + step + options.length) % options.length];
          store.set({ ...state, active: next?.id });
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          const option = options[index];
          if (option) state.pick(option);
          return option !== undefined;
        }
        if (event.key === "Escape") event.stopPropagation();
        return false;
      },
    };
  };
}
