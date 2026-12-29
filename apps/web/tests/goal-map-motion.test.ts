import { describe, expect, test } from "bun:test";

import type { Mission } from "../src/api/generated/model/mission";
import type { Objective } from "../src/api/generated/model/objective";
import { buildGoalTree, layoutGoalMap } from "../src/features/objectives/goal-map/layout";
import {
  easeOut,
  goalCardsAt,
  isGoalMotionStill,
  settledGoalCards,
  startGoalMotion,
  viewportAt,
  type GoalCard,
} from "../src/features/objectives/goal-map/motion";

const missions: Mission[] = [1, 2].map((number) => ({
  id: `m${number}`,
  number,
  text: `Mission ${number}`,
  archived_at: null,
}));

const objective = (id: string, mission: Mission, kpiIds: string[]) =>
  ({ id, name: id, mission, kpis: kpiIds.map((k) => ({ id: k, name: k })) }) as Objective;

const tree = buildGoalTree({
  divisionId: "d1",
  vision: null,
  missions,
  objectives: [
    objective("o1", missions[0]!, ["k1", "k2"]),
    objective("o2", missions[0]!, ["k3"]),
    objective("o3", missions[1]!, []),
  ],
});

const layoutWith = (...collapsed: string[]) => layoutGoalMap(tree, new Set(collapsed), new Map());
const byId = (cards: readonly GoalCard[]) => new Map(cards.map((c) => [c.node.id, c]));
const poses = (cards: readonly GoalCard[]) =>
  cards.map((c) => [c.node.id, c.y, c.opacity, c.leaving]);

describe("startGoalMotion", () => {
  test("new cards start faded out at the row of the card that was unfolded", () => {
    const folded = layoutWith("mission:m1");
    const open = layoutWith();
    const first = byId(goalCardsAt(open, startGoalMotion(settledGoalCards(folded), open), 0));
    const parentY = folded.nodes.find((n) => n.id === "mission:m1")!.y;
    for (const id of ["objective:o1", "objective:o2", "kpi:k1", "kpi:k3"]) {
      expect([first.get(id)!.y, first.get(id)!.opacity]).toEqual([parentY, 0]);
    }
    expect(first.get("mission:m2")!.y).toBe(folded.nodes.find((n) => n.id === "mission:m2")!.y);
  });

  test("folded cards fade toward the folded card and are gone at the end", () => {
    const open = layoutWith();
    const folded = layoutWith("mission:m1");
    const motion = startGoalMotion(settledGoalCards(open), folded);
    const half = byId(goalCardsAt(folded, motion, 0.5));
    const k3 = half.get("kpi:k3")!;
    const k3Start = open.nodes.find((n) => n.id === "kpi:k3")!.y;
    expect(k3.leaving).toBe(true);
    expect(k3.opacity).toBe(0.5);
    expect(k3.y).toBe(k3Start / 2);
    expect(poses(goalCardsAt(folded, motion, 1))).toEqual(poses(settledGoalCards(folded)));
  });

  test("the folded card itself never moves", () => {
    const open = layoutWith();
    const folded = layoutWith("mission:m1");
    const motion = startGoalMotion(settledGoalCards(open), folded);
    for (const progress of [0, 0.3, 0.7, 1]) {
      expect(byId(goalCardsAt(folded, motion, progress)).get("mission:m1")!.y).toBe(0);
    }
  });

  test("an interrupted motion continues from what is on screen and ends settled", () => {
    const layouts = [layoutWith("mission:m1"), layoutWith(), layoutWith("objective:o1")];
    let shown = settledGoalCards(layoutWith());
    for (let click = 0; click < 12; click++) {
      const layout = layouts[click % layouts.length]!;
      const motion = startGoalMotion(shown, layout);
      const start = byId(goalCardsAt(layout, motion, 0));
      for (const card of shown) {
        expect(start.get(card.node.id)!.y).toBe(card.y);
        expect(start.get(card.node.id)!.opacity).toBe(card.opacity);
      }
      shown = goalCardsAt(layout, motion, 0.4);
      expect(new Set(shown.map((c) => c.node.id)).size).toBe(shown.length);
    }
    const last = layoutWith();
    const end = goalCardsAt(last, startGoalMotion(shown, last), 1);
    expect(poses(end)).toEqual(poses(settledGoalCards(last)));
  });

  test("is still when nothing on screen has to change", () => {
    const open = layoutWith();
    const still = startGoalMotion(settledGoalCards(open), open);
    expect(isGoalMotionStill(open, still)).toBe(true);
    const folded = layoutWith("objective:o2");
    expect(isGoalMotionStill(folded, startGoalMotion(settledGoalCards(open), folded))).toBe(false);
  });
});

describe("easeOut", () => {
  test("runs from 0 to 1, never backwards, and slows down", () => {
    const steps = Array.from({ length: 21 }, (_, i) => easeOut(i / 20));
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)).toBe(1);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!).toBeGreaterThanOrEqual(steps[i - 1]!);
    }
    expect(steps[5]!).toBeGreaterThan(0.6);
  });
});

describe("viewportAt", () => {
  test("moves between two positions at the same zoom", () => {
    const from = { x: 0, y: 100, zoom: 0.85 };
    const to = { x: -40, y: 20, zoom: 0.85 };
    expect(viewportAt(from, to, 0.5)).toEqual({ x: -20, y: 60, zoom: 0.85 });
    expect(viewportAt(from, to, 1)).toEqual(to);
  });
});
