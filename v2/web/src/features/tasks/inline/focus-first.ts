export function focusFirst(...targets: readonly (HTMLElement | null)[]) {
  const target =
    targets.find((element) => element !== null) ??
    document.querySelector<HTMLElement>("[data-slot=sheet-content]") ??
    document.querySelector<HTMLElement>("main h1");
  target?.focus({ preventScroll: true });
}
