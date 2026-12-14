/** A control's visible label text, without RequiredMark's "*" and sr-only "required". */
export function labelText(control: HTMLInputElement | null): string {
  const label = control?.labels?.[0];
  if (!label) return "";
  const copy = label.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(".sr-only, [aria-hidden='true']").forEach((n) => n.remove());
  return copy.textContent?.trim() ?? "";
}
