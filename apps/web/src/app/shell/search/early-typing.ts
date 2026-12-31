let typed = "";
let stopCapture: (() => void) | null = null;

export function captureTyping(onCancel: () => void): void {
  if (stopCapture) return;
  typed = "";
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (event.key === "Escape") onCancel();
    else if (event.key === "Backspace") typed = typed.slice(0, -1);
    else if (event.key.length === 1) typed += event.key;
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener("keydown", onKeyDown, true);
  stopCapture = () => window.removeEventListener("keydown", onKeyDown, true);
}

export function takeTyped(): string {
  stopCapture?.();
  stopCapture = null;
  const text = typed;
  typed = "";
  return text;
}
