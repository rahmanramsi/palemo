type AskFirst = (proceed: () => void, picker: HTMLElement | null) => void;

const OPEN_PICKER =
  '[aria-expanded="true"]:is([data-slot="select-trigger"], [data-slot="division-switcher"])';

let current: AskFirst | null = null;

export function guardSwitch(ask: AskFirst): () => void {
  current = ask;
  return () => {
    if (current === ask) current = null;
  };
}

export function whenSwitchAllowed(proceed: () => void): void {
  if (!current) {
    proceed();
    return;
  }
  current(proceed, document.querySelector<HTMLElement>(OPEN_PICKER));
}

const FOCUS_WAIT_FRAMES = 60;

export function focusAfterDialog(target: HTMLElement | null): void {
  let frames = 0;
  const step = () => {
    frames += 1;
    if (document.querySelector('[data-slot="alert-dialog-content"]')) {
      if (frames < FOCUS_WAIT_FRAMES) requestAnimationFrame(step);
      return;
    }
    if (document.activeElement === document.body) target?.focus({ preventScroll: true });
  };
  requestAnimationFrame(step);
}
