import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { Mission } from "@/api/generated/model/mission";
import type { MissionSummaryItem } from "@/api/generated/model/missionSummaryItem";
import type { Objective } from "@/api/generated/model/objective";
import type { TaskAssignee } from "@/api/generated/model/taskAssignee";
import { isKpiLate } from "@/features/objectives/components/kpi-cells";
import { goalRefText, type GoalRef } from "@/features/objectives/goals/goal-ref";
import type { GoalGroup, GoalSort } from "@/features/objectives/goals/goal-search";
import { missionGroups } from "@/features/objectives/mission-list";

type NodeBase = {
  key: string;
  id: string;
  name: string;
  division: GoalTreeDivision;
  achievement: number | null;
  children: GoalNode[];
};

export type MissionNode = NodeBase & {
  kind: "mission";
  mission: Mission;
  summary: MissionSummaryItem | null;
};
export type ObjectiveNode = NodeBase & { kind: "objective"; objective: Objective };
export type KpiNode = NodeBase & { kind: "kpi"; kpi: KpiSummary; objective: Objective };
export type PersonNode = NodeBase & { kind: "person"; person: TaskAssignee | null };
export type DivisionNode = NodeBase & { kind: "division" };
export type GoalNode = MissionNode | ObjectiveNode | KpiNode | PersonNode | DivisionNode;

export type GoalFilter = { late: boolean; needsActual: boolean; withoutPic: boolean };
export const noGoalFilter: GoalFilter = { late: false, needsActual: false, withoutPic: false };

export const OPEN_ALL_KPIS_MAX = 40;

export const isFiltered = (filter: GoalFilter) =>
  filter.late || filter.needsActual || filter.withoutPic;

const passes = (kpi: KpiSummary, filter: GoalFilter) =>
  (!filter.late || isKpiLate(kpi)) &&
  (!filter.needsActual || kpi.needs_checkin) &&
  (!filter.withoutPic || kpi.pics.length === 0);

function kpiNode(
  division: GoalTreeDivision,
  objective: Objective,
  kpi: KpiSummary,
  prefix = "",
): KpiNode {
  return {
    kind: "kpi",
    key: `${prefix}kpi.${kpi.id}`,
    id: kpi.id,
    name: kpi.name,
    division,
    achievement: kpi.monitoring ? null : kpi.achievement,
    children: [],
    kpi,
    objective,
  };
}

function missionNodes(
  division: GoalTreeDivision,
  filter: GoalFilter,
  keep: ReadonlySet<string>,
): MissionNode[] {
  const filtered = isFiltered(filter);
  const lateOnly = filter.late && !filter.needsActual && !filter.withoutPic;
  return missionGroups(division.missions, division.objectives).flatMap(
    ({ mission, summary, objectives }): MissionNode[] => {
      const children = objectives.flatMap((objective): ObjectiveNode[] => {
        const kpis = objective.kpis.filter((kpi) => keep.has(kpi.id) || passes(kpi, filter));
        const lateItself = lateOnly && objective.risk_status === "late";
        if (filtered && kpis.length === 0 && !lateItself && !keep.has(objective.id)) return [];
        return [
          {
            kind: "objective",
            key: `objective.${objective.id}`,
            id: objective.id,
            name: objective.name,
            division,
            achievement: objective.achievement,
            children: kpis.map((kpi) => kpiNode(division, objective, kpi)),
            objective,
          },
        ];
      });
      const hidden = filtered || (mission.archived_at !== null && !summary?.objective_count);
      if (children.length === 0 && hidden) return [];
      return [
        {
          kind: "mission",
          key: `mission.${mission.id}`,
          id: mission.id,
          name: mission.text,
          division,
          achievement: summary?.achievement ?? null,
          children,
          mission,
          summary,
        },
      ];
    },
  );
}

function kpiNodesOf(missions: readonly MissionNode[]): KpiNode[] {
  return missions
    .flatMap((mission) => mission.children)
    .flatMap((objective) => objective.children)
    .filter((node) => node.kind === "kpi");
}

function personNodes(kpis: readonly KpiNode[], compare: Compare, prefix: string): PersonNode[] {
  const people = new Map<string, { person: TaskAssignee; kpis: KpiNode[] }>();
  const alone: KpiNode[] = [];
  for (const node of kpis) {
    if (node.kpi.pics.length === 0) alone.push(node);
    for (const person of node.kpi.pics) {
      const group = people.get(person.id);
      if (group) group.kpis.push(node);
      else people.set(person.id, { person, kpis: [node] });
    }
  }
  const nodeOf = (person: TaskAssignee | null, own: readonly KpiNode[]): PersonNode[] => {
    const [first] = own;
    if (!first) return [];
    const key = `${prefix}person.${person?.id ?? "none"}`;
    return [
      {
        kind: "person",
        key,
        id: person?.id ?? "none",
        name: person?.name ?? "",
        division: first.division,
        achievement: null,
        children: own.map((node) => kpiNode(node.division, node.objective, node.kpi, `${key}/`)),
        person,
      },
    ];
  };
  return [
    ...[...people.values()]
      .sort((a, b) => compare(a.person.name, b.person.name))
      .flatMap(({ person, kpis: own }) => nodeOf(person, own)),
    ...nodeOf(null, alone),
  ];
}

type Compare = (a: string, b: string) => number;

function compareFigures(a: number | null, b: number | null, sign: number): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return sign * (a - b);
}

const weightOf = (node: GoalNode) =>
  node.kind === "kpi" && !node.kpi.monitoring ? node.kpi.weight : null;

export function sortGoalNodes(
  nodes: readonly GoalNode[],
  sort: GoalSort | null,
  compare: Compare,
): GoalNode[] {
  if (!sort) return [...nodes];
  const sign = sort.descending ? -1 : 1;
  const order = (a: GoalNode, b: GoalNode) => {
    if (sort.by === "name") return sign * compare(a.name, b.name);
    if (sort.by === "division") return sign * compare(a.division.name, b.division.name);
    if (sort.by === "weight") return compareFigures(weightOf(a), weightOf(b), sign);
    return compareFigures(a.achievement, b.achievement, sign);
  };
  return nodes
    .map((node) => ({ ...node, children: sortGoalNodes(node.children, sort, compare) }))
    .sort(order);
}

export type GoalTreeView = {
  group: GoalGroup;
  filter: GoalFilter;
  keep?: ReadonlySet<string>;
  sort: GoalSort | null;
  compare: Compare;
  asRows?: (division: GoalTreeDivision) => boolean;
};

export function goalNodes(
  divisions: readonly GoalTreeDivision[],
  { group, filter, keep = new Set(), sort, compare, asRows = () => false }: GoalTreeView,
): GoalNode[] {
  const grouped = (own: readonly GoalTreeDivision[], prefix = ""): GoalNode[] => {
    const missions = own.flatMap((division) => missionNodes(division, filter, keep));
    if (group === "mission") return sortGoalNodes(missions, sort, compare);
    const kpis = kpiNodesOf(missions);
    if (group === "kpi") return sortGoalNodes(kpis, sort, compare);
    return personNodes(kpis, compare, prefix).map((node) => ({
      ...node,
      children: sortGoalNodes(node.children, sort, compare),
    }));
  };
  const rows = divisions.filter(asRows).map((division): DivisionNode => ({
    kind: "division",
    key: `division.${division.id}`,
    id: division.id,
    name: division.name,
    division,
    achievement: division.achievement,
    children: grouped([division], `division.${division.id}/`),
  }));
  return [...grouped(divisions.filter((division) => !asRows(division))), ...rows];
}

export type GoalLine = { node: GoalNode; level: number; open: boolean; key: string };

export const isBranch = (node: GoalNode) => node.kind === "division" || node.children.length > 0;

export function goalLines(
  nodes: readonly GoalNode[],
  isOpen: (node: GoalNode) => boolean,
  level = 0,
): GoalLine[] {
  return nodes.flatMap((node) => {
    const open = isBranch(node) && isOpen(node);
    return [
      { node, level, open, key: node.key },
      ...(open ? goalLines(node.children, isOpen, level + 1) : []),
    ];
  });
}

export function goalBranches(nodes: readonly GoalNode[]): GoalNode[] {
  return nodes.flatMap((node) =>
    node.children.length > 0 ? [node, ...goalBranches(node.children)] : [],
  );
}

export function goalPathTo(nodes: readonly GoalNode[], id: string): GoalNode[] | null {
  for (const node of nodes) {
    if (node.id === id) return [];
    const below = goalPathTo(node.children, id);
    if (below) return [node, ...below];
  }
  return null;
}

export function goalNodeRef(node: GoalNode): GoalRef | null {
  if (node.kind === "person")
    return node.person ? { kind: "person", id: node.id, divisionId: node.division.id } : null;
  return { kind: node.kind, id: node.id };
}

export function goalNodeRefText(node: GoalNode): string | null {
  const ref = goalNodeRef(node);
  return ref ? goalRefText(ref) : null;
}
