import { isRecordId } from "@/shared/detail/record-id";
import type { SearchField } from "@/shared/lib/search";

const plainKinds = ["kpi", "objective", "mission", "division"] as const;
type PlainKind = (typeof plainKinds)[number];

type PlainRef = { [K in PlainKind]: { kind: K; id: string } }[PlainKind];

export type GoalRef = PlainRef | { kind: "person"; id: string; divisionId: string };

const PART_SEPARATOR = ".";
const REF_SEPARATOR = "_";
const MAX_DEPTH = 6;

const isPlainKind = (kind: string | undefined): kind is PlainKind =>
  (plainKinds as readonly string[]).includes(kind ?? "");

export function goalRefText(ref: GoalRef): string {
  const parts = ref.kind === "person" ? [ref.id, ref.divisionId] : [ref.id];
  return [ref.kind, ...parts].join(PART_SEPARATOR);
}

export function parseGoalRef(text: string): GoalRef | null {
  const [kind, id, divisionId, ...rest] = text.split(PART_SEPARATOR);
  if (rest.length > 0 || id === undefined || !isRecordId(id)) return null;
  if (kind === "person")
    return divisionId !== undefined && isRecordId(divisionId) ? { kind, id, divisionId } : null;
  return isPlainKind(kind) && divisionId === undefined ? { kind, id } : null;
}

export function parseGoalStack(value: unknown): GoalRef[] {
  if (typeof value !== "string" || value === "") return [];
  const refs = value.split(REF_SEPARATOR).map(parseGoalRef);
  return refs.length <= MAX_DEPTH && refs.every((ref) => ref !== null) ? refs : [];
}

export function goalStackText(stack: readonly GoalRef[]): string | undefined {
  return stack.length > 0 ? stack.map(goalRefText).join(REF_SEPARATOR) : undefined;
}

export function goalStackWith(stack: readonly GoalRef[], ref: GoalRef): GoalRef[] {
  const text = goalRefText(ref);
  const at = stack.findIndex((other) => goalRefText(other) === text);
  return at >= 0 ? stack.slice(0, at + 1) : [...stack, ref].slice(-MAX_DEPTH);
}

export const goalStackParam: SearchField<string | undefined, string | undefined> = {
  parse: (value) => goalStackText(parseGoalStack(value)),
};
