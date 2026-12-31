import { describe, expect, test } from "bun:test";

import type { GoalTreeDivision } from "../src/api/generated/model/goalTreeDivision";
import type { Objective } from "../src/api/generated/model/objective";
import {
  goalBranches,
  goalLines,
  goalNodes,
  goalPathTo,
  noGoalFilter,
  type GoalNode,
  type GoalTreeView,
} from "../src/features/objectives/goals/goal-tree";
import { withMoreObjectives } from "../src/features/objectives/goals/goal-tree-queries";

const ana = { id: "ana", name: "Ana" };
const budi = { id: "budi", name: "Budi" };
const kpi = (id: string, patch = {}) => ({
  id,
  name: id,
  weight: 50,
  achievement: 50,
  monitoring: false,
  risk_status: "on_track",
  needs_checkin: false,
  pics: [ana],
  ...patch,
});
const mission = (id: string, patch = {}) => ({
  id,
  number: 1,
  text: id,
  archived_at: null,
  ...patch,
});
const objective = (id: string, missionId: string, kpis: object[], patch = {}) =>
  ({
    id,
    name: id,
    mission: mission(missionId),
    achievement: 50,
    risk_status: "on_track",
    kpis,
    ...patch,
  }) as unknown as Objective;

const division = {
  id: "d1",
  name: "Operations",
  achievement: 60,
  objective_count: 3,
  missions: [
    { mission: mission("m1"), objective_count: 2, achievement: 40 },
    { mission: mission("m2"), objective_count: 1, achievement: null },
    { mission: mission("m3"), objective_count: 0, achievement: null },
    {
      mission: mission("old", { archived_at: "2026-01-01" }),
      objective_count: 0,
      achievement: null,
    },
  ],
  objectives: [
    objective("o1", "m1", [
      kpi("k1", { achievement: 90, needs_checkin: true }),
      kpi("k2", { achievement: null, pics: [ana, budi] }),
      kpi("k3", { achievement: 10, monitoring: true, pics: [] }),
    ]),
    objective("o2", "m1", [kpi("k4", { achievement: 20, risk_status: "late" })]),
    objective("o3", "m2", [], { risk_status: "late" }),
  ],
} as unknown as GoalTreeDivision;

const view = (patch: Partial<GoalTreeView> = {}): GoalTreeView => ({
  group: "mission",
  filter: noGoalFilter,
  sort: null,
  compare: (a, b) => a.localeCompare(b),
  ...patch,
});
const ids = (nodes: readonly GoalNode[]) => nodes.map((node) => node.id);
const allIds = (nodes: readonly GoalNode[]): string[] =>
  nodes.flatMap((node) => [node.id, ...allIds(node.children)]);

describe("goal tree", () => {
  test("empty missions stay, unused archived missions do not", () => {
    expect(ids(goalNodes([division], view()))).toEqual(["m1", "m2", "m3"]);
  });

  test("a filter keeps only the path to the matches", () => {
    const filter = { ...noGoalFilter, needsActual: true };
    expect(allIds(goalNodes([division], view({ filter })))).toEqual(["m1", "o1", "k1"]);
  });

  test("late also finds an objective that is late itself", () => {
    const filter = { ...noGoalFilter, late: true };
    expect(allIds(goalNodes([division], view({ filter })))).toEqual(["m1", "o2", "k4", "m2", "o3"]);
    const both = { ...filter, withoutPic: true };
    expect(goalNodes([division], view({ filter: both }))).toEqual([]);
  });

  test("a row just added stays visible beside the matches of a filter", () => {
    const filter = { ...noGoalFilter, needsActual: true };
    const rows = (keep: string[]) =>
      allIds(goalNodes([division], view({ filter, keep: new Set(keep) })));
    expect(rows(["o3"])).toEqual(["m1", "o1", "k1", "m2", "o3"]);
    expect(rows(["k4"])).toEqual(["m1", "o1", "k1", "o2", "k4"]);
  });

  test("a KPI with two PICs is under both, and rows keep their own key", () => {
    const people = goalNodes([division], view({ group: "pic" }));
    expect(people.map((node) => [node.id, ids(node.children)])).toEqual([
      ["ana", ["k1", "k2", "k4"]],
      ["budi", ["k2"]],
      ["none", ["k3"]],
    ]);
    const keys = goalLines(people, () => true).map((line) => line.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("missing figures come last in both directions", () => {
    const kpis = (descending: boolean) =>
      ids(goalNodes([division], view({ group: "kpi", sort: { by: "achievement", descending } })));
    expect(kpis(true)).toEqual(["k1", "k4", "k2", "k3"]);
    expect(kpis(false)).toEqual(["k4", "k1", "k2", "k3"]);
  });

  test("closed rows hide what is below them", () => {
    const nodes = goalNodes([division], view());
    const lines = goalLines(nodes, (node) => node.id === "m1");
    expect(lines.map((line) => [line.node.id, line.level, line.open])).toEqual([
      ["m1", 0, true],
      ["o1", 1, false],
      ["o2", 1, false],
      ["m2", 0, false],
      ["m3", 0, false],
    ]);
    expect(ids(goalBranches(nodes))).toEqual(["m1", "o1", "o2", "m2"]);
  });

  test("the path to a KPI names the rows to open", () => {
    const nodes = goalNodes([division], view());
    expect(ids(goalPathTo(nodes, "k4") ?? [])).toEqual(["m1", "o2"]);
    expect(goalPathTo(nodes, "gone")).toBeNull();
  });

  test("a division that is not loaded is a row of its own", () => {
    const nodes = goalNodes([division], view({ asRows: () => true }));
    expect(nodes.map((node) => node.kind)).toEqual(["division"]);
  });

  test("more objectives are added once", () => {
    const [known] = division.objectives;
    if (!known) throw new Error("no objective");
    expect(withMoreObjectives(division, [known])).toBe(division);
    const more = withMoreObjectives(division, [known, objective("o4", "m1", [])]);
    expect(more.objectives).toHaveLength(4);
  });
});
