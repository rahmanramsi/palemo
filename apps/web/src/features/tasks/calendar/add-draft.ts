export type AddDraft = { title: string; saving: boolean };

const empty: AddDraft = { title: "", saving: false };

export function createAddDraft(title = "") {
  let draft: AddDraft = { ...empty, title };
  let focusAsked = false;
  const listeners = new Set<() => void>();
  const set = (next: AddDraft) => {
    draft = next;
    listeners.forEach((listener) => listener());
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    read: () => draft,
    hasText: () => draft.title.trim() !== "",
    write: (title: string) => set({ ...draft, title }),
    clear: () => set({ ...draft, title: "" }),
    save: async (create: (title: string) => Promise<boolean>) => {
      const title = draft.title.trim();
      if (!title || draft.saving) return;
      set({ ...draft, saving: true });
      const created = await create(title);
      set(created ? empty : { ...draft, saving: false });
    },
    askFocus: () => {
      focusAsked = true;
    },
    takeFocus: () => {
      const asked = focusAsked;
      focusAsked = false;
      return asked;
    },
  };
}

export type AddDraftStore = ReturnType<typeof createAddDraft>;
