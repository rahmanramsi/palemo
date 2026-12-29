import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";

const KEYBOARD_PX = 100;
const KEYS_BY_INPUT: Record<string, string> = {
  insertLineBreak: "Enter",
  insertParagraph: "Enter",
  deleteContentBackward: "Backspace",
  deleteWordBackward: "Backspace",
  deleteContentForward: "Delete",
};

export function keyMissedByKeyboard(
  lastKey: string | null,
  event: Pick<InputEvent, "inputType" | "isComposing">,
): string | null {
  const isKnown = lastKey !== null && lastKey !== "Unidentified" && lastKey !== "Process";
  return isKnown || event.isComposing ? null : (KEYS_BY_INPUT[event.inputType] ?? null);
}

function screenHeight(): number {
  return window.visualViewport?.height ?? window.innerHeight;
}

export type Keyboard = {
  isOpen: () => boolean;
  open: () => void;
  allow: () => void;
  keepAsItIs: () => void;
  close: () => void;
};

export function controlKeyboard(
  editor: CanvasEditorInstance,
  input: HTMLTextAreaElement,
): Keyboard {
  const cursor = editor.draw.getCursor() as unknown as { focus: () => void };
  const focus = cursor.focus.bind(cursor);
  let allowed = false;
  cursor.focus = () => {
    if (allowed) focus();
  };
  input.blur();
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("autocorrect", "off");
  input.spellcheck = false;
  let lastKey: string | null = null;
  input.addEventListener(
    "keydown",
    (event) => {
      if (event.isTrusted) lastKey = event.key;
    },
    true,
  );
  input.addEventListener("beforeinput", (event) => {
    const key = keyMissedByKeyboard(lastKey, event);
    lastKey = null;
    if (key === null) return;
    event.preventDefault();
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  let heightWithoutKeyboard: number | null = null;
  const isOpen = () => document.activeElement === input;
  return {
    isOpen,
    open: () => {
      allowed = true;
      heightWithoutKeyboard = screenHeight();
      focus();
    },
    allow: () => {
      const isShown =
        heightWithoutKeyboard === null || screenHeight() < heightWithoutKeyboard - KEYBOARD_PX;
      heightWithoutKeyboard = null;
      if (!isShown) input.blur();
      allowed = true;
    },
    keepAsItIs: () => {
      allowed = isOpen();
    },
    close: () => {
      allowed = false;
      input.blur();
    },
  };
}
