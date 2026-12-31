import type { Editor } from "@tiptap/core";
import { useEffect, useEffectEvent } from "react";

import type {
  InsertPart,
  InsertPartGroup,
} from "@/features/knowledge/document/editor/insert-parts";
import type { PopupStore } from "@/shared/editor/popup-list";

export type EditorHooks = {
  choosePicture: () => void;
  editLink: () => void;
  focusToolbar: () => void;
  focusBubble: () => void;
  comment: () => void;
  chooseTableSize: () => void;
  openAddress: (href: string) => void;
};

export type SlashParts = {
  store: PopupStore<InsertPartGroup, InsertPart>;
  element: HTMLElement;
};

const hooks = new WeakMap<Editor, Partial<EditorHooks>>();
const slashes = new WeakMap<Editor, SlashParts>();

export const hooksOf = (editor: Editor): Partial<EditorHooks> => hooks.get(editor) ?? {};

export function setHook<Name extends keyof EditorHooks>(
  editor: Editor,
  name: Name,
  hook: EditorHooks[Name],
): () => void {
  const all = hooks.get(editor) ?? {};
  const before = all[name];
  all[name] = hook;
  hooks.set(editor, all);
  return () => {
    if (all[name] !== hook) return;
    if (before) all[name] = before;
    else delete all[name];
  };
}

export function useEditorHook(
  editor: Editor,
  name: Exclude<keyof EditorHooks, "openAddress">,
  isOn: boolean,
  hook: () => void,
) {
  const run = useEffectEvent(hook);
  useEffect(() => (isOn ? setHook(editor, name, () => run()) : undefined), [editor, name, isOn]);
}

export const setSlashParts = (editor: Editor, parts: SlashParts) => void slashes.set(editor, parts);
export const slashPartsOf = (editor: Editor): SlashParts | undefined => slashes.get(editor);
