const interactive = "a, button, input, select, textarea, summary, [contenteditable='true']";
const waitForDoubleClickMs = 220;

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
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (event: React.MouseEvent<HTMLElement>) => {
    clearTimeout(timer);
    if (event.detail > 1 || event.defaultPrevented) return;
    const target = event.target;
    const click: TextClick = {
      button: event.button,
      modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
      onInteractive: target instanceof Element && target.closest(interactive) !== null,
      selectedText: selectedText(),
    };
    if (!opensEditor(click)) return;
    const { clientX: x, clientY: y, currentTarget } = event;
    timer = setTimeout(() => {
      if (selectedText() === "") open({ x, y }, currentTarget);
    }, waitForDoubleClickMs);
  };
}
