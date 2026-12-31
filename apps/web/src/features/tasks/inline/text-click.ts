const interactive = "a, button, input, select, textarea, summary, [contenteditable='true']";

export type TextClick = {
  button: number;
  modified: boolean;
  onInteractive: boolean;
  selectedText: string;
};

export function opensEditor(click: TextClick): boolean {
  return click.button === 0 && !click.modified && !click.onInteractive && click.selectedText === "";
}

export function selectedText(): string {
  return window.getSelection()?.toString() ?? "";
}

export function onPlainTextClick(open: (at: { x: number; y: number }, text: HTMLElement) => void) {
  return (event: React.MouseEvent<HTMLElement>) => {
    if (event.detail > 1 || event.defaultPrevented) return;
    const target = event.target;
    const click: TextClick = {
      button: event.button,
      modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
      onInteractive: target instanceof Element && target.closest(interactive) !== null,
      selectedText: selectedText(),
    };
    if (opensEditor(click)) open({ x: event.clientX, y: event.clientY }, event.currentTarget);
  };
}
