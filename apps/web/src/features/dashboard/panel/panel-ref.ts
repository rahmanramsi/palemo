import type { SearchField } from "@/shared/lib/search";

export type PanelRef =
  | { kind: "kpi"; id: string }
  | { kind: "division"; id: string }
  | { kind: "person"; id: string; divisionId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PART_SEPARATOR = ".";
const REF_SEPARATOR = "_";
const MAX_DEPTH = 6;

export function panelRefText(ref: PanelRef): string {
  const parts = ref.kind === "person" ? [ref.id, ref.divisionId] : [ref.id];
  return [ref.kind, ...parts].join(PART_SEPARATOR);
}

export function parsePanelRef(text: string): PanelRef | null {
  const [kind, id = "", divisionId = "", ...rest] = text.split(PART_SEPARATOR);
  if (rest.length > 0 || !UUID.test(id)) return null;
  if (kind === "person") return UUID.test(divisionId) ? { kind, id, divisionId } : null;
  if (divisionId !== "") return null;
  return kind === "kpi" || kind === "division" ? { kind, id } : null;
}

export function parsePanelStack(value: unknown): PanelRef[] {
  if (typeof value !== "string" || value === "") return [];
  const refs = value.split(REF_SEPARATOR).map(parsePanelRef);
  return refs.length <= MAX_DEPTH && refs.every((ref) => ref !== null) ? refs : [];
}

export function panelStackText(stack: readonly PanelRef[]): string | undefined {
  return stack.length > 0 ? stack.map(panelRefText).join(REF_SEPARATOR) : undefined;
}

export function stackWith(stack: readonly PanelRef[], ref: PanelRef): PanelRef[] {
  const text = panelRefText(ref);
  const at = stack.findIndex((other) => panelRefText(other) === text);
  return at >= 0 ? stack.slice(0, at + 1) : [...stack, ref].slice(-MAX_DEPTH);
}

export const panelParam: SearchField<string | undefined, string | undefined> = {
  parse: (value) => panelStackText(parsePanelStack(value)),
};
