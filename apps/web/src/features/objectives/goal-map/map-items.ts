import type { GoalTreeDivision } from "@/api/generated/model/goalTreeDivision";
import {
  goalNodes,
  noGoalFilter,
  type GoalNode,
  type KpiNode,
  type MissionNode,
  type ObjectiveNode,
} from "@/features/objectives/goals/goal-tree";
import { branchKeyOf } from "@/features/objectives/goals/goal-search";

const FEW_OBJECTIVES = 12;

type MapGoal = MissionNode | ObjectiveNode | KpiNode;

export type MapItem = {
  id: string;
  ref: string;
  kind: "vision" | MapGoal["kind"];
  name: string | null;
  achievement: number | null;
  children: MapItem[];
  node: MapGoal | null;
};

const isMapGoal = (node: GoalNode): node is MapGoal =>
  node.kind === "mission" || node.kind === "objective" || node.kind === "kpi";

const itemOf = (node: MapGoal): MapItem => ({
  id: node.id,
  ref: `${node.kind}.${node.id}`,
  kind: node.kind,
  name: node.name,
  achievement: node.achievement,
  children: node.children.filter(isMapGoal).map(itemOf),
  node,
});

export function goalMapRoot(division: GoalTreeDivision): MapItem {
  const missions = goalNodes([division], {
    group: "mission",
    filter: noGoalFilter,
    sort: null,
    compare: () => 0,
  });
  return {
    id: division.id,
    ref: `division.${division.id}`,
    kind: "vision",
    name: division.vision,
    achievement: division.achievement,
    children: missions.filter(isMapGoal).map(itemOf),
    node: null,
  };
}

export function mapItemsById(root: MapItem): ReadonlyMap<string, MapItem> {
  const items = new Map<string, MapItem>();
  const add = (item: MapItem) => {
    items.set(item.id, item);
    item.children.forEach(add);
  };
  add(root);
  return items;
}

export function firstOpenBranches(root: MapItem): ReadonlySet<string> {
  const objectives = root.children.reduce((sum, mission) => sum + mission.children.length, 0);
  const missions = objectives <= FEW_OBJECTIVES ? root.children : [];
  return new Set([root, ...missions].map((item) => branchKeyOf(item.id)));
}

export function branchesAbove(root: MapItem, id: string): string[] {
  const search = (item: MapItem): string[] | null => {
    if (item.id === id) return [];
    for (const child of item.children) {
      const below = search(child);
      if (below) return [item.id, ...below];
    }
    return null;
  };
  return search(root) ?? [];
}
