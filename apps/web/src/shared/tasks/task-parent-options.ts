import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import type { TaskParent } from "@/shared/tasks/task-parent";

export type LinkedTaskParent = Exclude<TaskParent, { kind: "standalone" }>;

export type TaskParentOption = { parent: LinkedTaskParent; detail?: string | undefined };

export function isSameParent(a: TaskParent, b: TaskParent): boolean {
  if (a.kind === "standalone" || b.kind === "standalone") return a.kind === b.kind;
  return a.kind === b.kind && a.id === b.id;
}

export function linkableKpis(
  rows: readonly KpiWithObjective[],
  fromYear: number,
): TaskParentOption[] {
  return rows
    .filter(({ objective }) => objective.year >= fromYear)
    .map(({ kpi, objective }) => ({
      parent: { kind: "kpi", id: kpi.id, name: kpi.name, divisionId: objective.division_id },
      detail: `${objective.name} ${objective.year}`,
    }));
}

export function optionMatches({ parent, detail }: TaskParentOption, typed: string): boolean {
  return `${parent.name} ${detail ?? ""}`.toLocaleLowerCase().includes(typed.toLocaleLowerCase());
}

export function withCurrentFirst(
  current: TaskParent,
  kind: LinkedTaskParent["kind"],
  found: readonly TaskParentOption[],
  searching: boolean,
): TaskParentOption[] {
  if (searching || current.kind !== kind) return [...found];
  const known = found.find((option) => isSameParent(option.parent, current));
  return [
    known ?? { parent: current },
    ...found.filter((option) => !isSameParent(option.parent, current)),
  ];
}

export function withoutListed(
  options: readonly TaskParentOption[],
  listed: readonly TaskParentOption[],
): TaskParentOption[] {
  return options.filter(
    (option) => !listed.some((known) => isSameParent(known.parent, option.parent)),
  );
}
