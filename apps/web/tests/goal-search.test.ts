import { describe, expect, test } from "bun:test";

import {
  goalRefText,
  goalStackText,
  goalStackWith,
  parseGoalRef,
  parseGoalStack,
  type GoalRef,
} from "../src/features/objectives/goals/goal-ref";
import { goalReturnFrom, goalRevealFrom } from "../src/features/objectives/goals/goal-return";
import {
  branchesText,
  branchKeyOf,
  nextGoalSort,
  parseBranches,
  parseGoalSort,
  withoutMissionParam,
} from "../src/features/objectives/goals/goal-search";
import { goalViewAfter } from "../src/features/objectives/goals/goal-view";

const id = (n: number) => `0193f0d2-7a3c-7000-8000-00000000d10${n}`;
const kpi: GoalRef = { kind: "kpi", id: id(1) };
const objective: GoalRef = { kind: "objective", id: id(2) };
const person: GoalRef = { kind: "person", id: id(3), divisionId: id(4) };

describe("open item in the address", () => {
  test("a stack survives the address", () => {
    const stack = [kpi, objective, person];
    expect(parseGoalStack(goalStackText(stack))).toEqual(stack);
    expect(goalStackText([])).toBeUndefined();
  });

  test("anything malformed opens nothing", () => {
    for (const text of [
      "",
      "kpi",
      "kpi.x",
      `task.${id(1)}`,
      `person.${id(1)}`,
      `kpi.${id(1)}.${id(2)}`,
    ])
      expect(parseGoalRef(text)).toBeNull();
    expect(parseGoalStack(`${goalRefText(kpi)}_kpi.x`)).toEqual([]);
    expect(parseGoalStack(7)).toEqual([]);
  });

  test("an item already in the stack goes back to it", () => {
    expect(goalStackWith([kpi, objective, person], kpi)).toEqual([kpi]);
    expect(goalStackWith([kpi], objective)).toEqual([kpi, objective]);
  });
});

describe("sort", () => {
  test("a third press removes the sort", () => {
    const first = nextGoalSort(null, "achievement");
    const second = nextGoalSort(first, "achievement");
    expect([first?.descending, second?.descending]).toEqual([true, false]);
    expect(nextGoalSort(second, "achievement")).toBeNull();
    expect(nextGoalSort(first, "name")).toEqual({ by: "name", descending: false });
  });

  test("unknown columns are ignored", () => {
    expect(parseGoalSort("-weight")).toEqual({ by: "weight", descending: true });
    expect(parseGoalSort("risk")).toBeNull();
  });
});

describe("remembered table view", () => {
  const linked = { group: "kpi", risk: "late" } as const;

  test("a view that came with a link is not remembered", () => {
    expect(goalViewAfter({}, linked, linked)).toEqual({});
    expect(goalViewAfter({ sort: "name" }, linked, linked)).toEqual({ sort: "name" });
  });

  test("only what was changed is remembered", () => {
    expect(goalViewAfter({}, linked, { ...linked, sort: "-weight" })).toEqual({ sort: "-weight" });
    expect(goalViewAfter({ risk: "late" }, linked, { group: "kpi" })).toEqual({});
  });

  test("a table without any choice forgets the earlier one", () => {
    expect(goalViewAfter({ sort: "name", group: "pic" }, linked, {})).toEqual({});
  });
});

describe("open branches of the map", () => {
  test("all closed is not the same as not chosen", () => {
    expect(parseBranches(branchesText(new Set()))).toEqual(new Set());
    expect(parseBranches(undefined)).toBeNull();
    expect(parseBranches("zz")).toBeNull();
    const keys = new Set([branchKeyOf(id(1)), branchKeyOf(id(2))]);
    expect(parseBranches(branchesText(keys))).toEqual(keys);
  });
});

test("an old mission link opens the mission", () => {
  expect(withoutMissionParam({ mission: id(1), year: 2026 })).toEqual({
    year: 2026,
    show: `mission.${id(1)}`,
  });
  expect(withoutMissionParam({ mission: "none" })).toEqual({});
  expect(withoutMissionParam({ year: 2026 })).toBeNull();
});

describe("way back from a form", () => {
  const back = (goalReturn: unknown) => goalReturnFrom({ goalReturn } as never);

  test("only pages that show goals are accepted", () => {
    for (const href of [
      "/division?group=pic",
      "/division/map?show=x",
      "/my-kpis",
      `/objectives/${id(1)}`,
      `/kpis/${id(1)}#x`,
    ])
      expect(back(href)).toBe(href);
    for (const href of ["//evil.example/division", "https://evil.example", "/settings", null, 1])
      expect(back(href)).toBeNull();
  });

  test("the new row is a record id", () => {
    expect(goalRevealFrom({ goalReveal: id(1) } as never)).toBe(id(1));
    expect(goalRevealFrom({ goalReveal: '"]' } as never)).toBeNull();
  });
});
