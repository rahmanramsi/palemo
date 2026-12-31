import { useEffect, useLayoutEffect, useRef } from "react";

const textboxSelector = "[role=textbox]";

const isFocusLost = () => document.activeElement === document.body;

export function useKeepTypingFocus(locked: boolean) {
  const typing = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!locked) return;
    const focused = document.activeElement;
    typing.current =
      focused instanceof HTMLElement && focused.matches(textboxSelector) ? focused : null;
  }, [locked]);
  useEffect(() => {
    const textbox = typing.current;
    if (!textbox) return;
    if (!locked) {
      typing.current = null;
      if (textbox.isConnected && isFocusLost()) textbox.focus({ preventScroll: true });
      return;
    }
    if (textbox.isConnected && isFocusLost()) {
      textbox.setAttribute("tabindex", "0");
      textbox.focus({ preventScroll: true });
    }
    const leave = ({ target }: PointerEvent) => {
      if (!(target instanceof Node && textbox.contains(target))) typing.current = null;
    };
    document.addEventListener("pointerdown", leave, { capture: true });
    return () => document.removeEventListener("pointerdown", leave, { capture: true });
  }, [locked]);
}
