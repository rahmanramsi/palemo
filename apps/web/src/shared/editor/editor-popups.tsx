import { useEffect, useId, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import type { InsertGroup, InsertItem } from "@/shared/editor/insert-items";
import { InsertMenu } from "@/shared/editor/insert-menu";
import { MentionMenu } from "@/shared/editor/mention-menu";
import type { MentionPerson } from "@/shared/editor/mention-tokens";
import { optionId, type PopupStore } from "@/shared/editor/popup-list";

export function EditorPopups({
  dom,
  slashStore,
  slashElement,
  mentionStore,
  mentionElement,
}: {
  dom: HTMLElement | null;
  slashStore: PopupStore<InsertGroup, InsertItem>;
  slashElement: HTMLElement;
  mentionStore: PopupStore<MentionPerson, MentionPerson>;
  mentionElement: HTMLElement;
}) {
  const menuId = useId();
  const slash = useSyncExternalStore(slashStore.subscribe, slashStore.get);
  const mentioning = useSyncExternalStore(mentionStore.subscribe, mentionStore.get);
  const mentionOpen = mentioning !== null && mentioning.entries.length > 0;
  const popupOpen = slash !== null || mentionOpen;
  const active = slash?.active ?? mentioning?.active;
  useEffect(() => {
    if (!dom) return;
    if (popupOpen) {
      dom.setAttribute("aria-controls", menuId);
      if (active) dom.setAttribute("aria-activedescendant", optionId(menuId, active));
    } else {
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-activedescendant");
    }
  }, [dom, popupOpen, active, menuId]);

  return (
    <>
      {createPortal(
        slash ? (
          <InsertMenu
            id={menuId}
            groups={slash.entries}
            active={slash.active}
            onActive={(id) => slashStore.set({ ...slash, active: id })}
            onPick={slash.pick}
          />
        ) : null,
        slashElement,
      )}
      {createPortal(
        mentionOpen ? (
          <MentionMenu
            id={menuId}
            people={mentioning.entries}
            active={mentioning.active}
            onActive={(id) => mentionStore.set({ ...mentioning, active: id })}
            onPick={mentioning.pick}
          />
        ) : null,
        mentionElement,
      )}
    </>
  );
}
