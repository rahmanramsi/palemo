export type TextboxAttributes = Readonly<Record<string, string | undefined>>;

export function applyAttributes(dom: HTMLElement, attributes: TextboxAttributes) {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined) dom.removeAttribute(name);
    else dom.setAttribute(name, value);
  }
}
