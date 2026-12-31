import { describe, expect, test } from "bun:test";

import type { GoalTreeDivision } from "../src/api/generated/model/goalTreeDivision";
import {
  coversCard,
  EDGE,
  fittedView,
  keptInView,
  MAX_ZOOM,
  MIN_ZOOM,
  planGoalMap,
  spotsInView,
  startView,
  viewShowing,
  zoomedAt,
  zoomStep,
  type MapNode,
} from "../src/features/objectives/goal-map/layout";
import {
  branchesAbove,
  firstOpenBranches,
  goalMapRoot,
} from "../src/features/objectives/goal-map/map-items";

const size = { width: 240, height: 150, gap: 20, far: 36, drop: 60 };
const box = { width: 1000, height: 700 };
const noCorner = { width: 0, height: 0 };
const node = (id: string, children: MapNode[] = []): MapNode => ({ id, children });
const many = (prefix: string, count: number, below: (id: string) => MapNode[] = () => []) =>
  Array.from({ length: count }, (_, i) => node(`${prefix}${i}`, below(`${prefix}${i}`)));
const tree = node("root", [
  node("a", [node("a1", many("a1k", 3)), node("a2")]),
  node("b"),
  node("c", [node("c1", many("c1k", 5))]),
]);
const everything = () => true;

describe("map plan", () => {
  const plan = planGoalMap(tree, everything, size);
  const spots = [...plan.spots.values()];

  test("cards of one level never overlap", () => {
    for (const level of [1, 2, 3]) {
      const row = spots.filter((spot) => spot.level === level).sort((p, q) => p.x - q.x);
      row.slice(1).forEach((spot, i) => {
        expect(spot.x - (row[i]?.x ?? 0)).toBeGreaterThanOrEqual(size.width + size.gap - 0.001);
      });
    }
  });

  test("a parent is above the middle of its children, and nothing is cut off", () => {
    const x = (id: string) => plan.spots.get(id)?.x ?? NaN;
    expect(x("a")).toBeCloseTo((x("a1") + x("a2")) / 2);
    expect(x("root")).toBeCloseTo((x("a") + x("c")) / 2);
    expect(Math.min(...spots.map((spot) => spot.x)) - size.width / 2).toBeCloseTo(0);
    expect(Math.max(...spots.map((spot) => spot.x)) + size.width / 2).toBeCloseTo(plan.width);
  });

  test("a closed branch has no cards below it", () => {
    const closed = planGoalMap(tree, (id) => id === "root", size);
    expect([...closed.spots.keys()].sort()).toEqual(["a", "b", "c", "root"]);
  });

  test("a large division is planned quickly", () => {
    const large = node(
      "root",
      many("m", 20, (m) => many(`${m}o`, 25, (o) => many(`${o}k`, 10))),
    );
    const started = performance.now();
    const whole = planGoalMap(large, everything, size);
    expect(whole.spots.size).toBe(5521);
    expect(performance.now() - started).toBeLessThan(500);
    const shown = spotsInView(whole, startView(whole, box, "root", size, noCorner), box, size);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(60);
  });
});

describe("map view", () => {
  const plan = planGoalMap(tree, everything, size);

  test("zoom stays within its limits and keeps the point under the pointer", () => {
    const view = { x: 10, y: 20, zoom: 1 };
    const next = zoomedAt(view, 1.4, 300, 200);
    expect((300 - next.x) / next.zoom).toBeCloseTo(290);
    expect((200 - next.y) / next.zoom).toBeCloseTo(180);
    expect(zoomedAt(view, 99, 0, 0).zoom).toBe(MAX_ZOOM);
    expect(zoomedAt(view, 0, 0, 0).zoom).toBe(MIN_ZOOM);
    expect([zoomStep(1, 1), zoomStep(1, -1), zoomStep(0.6, 1)]).toEqual([1.25, 0.75, 0.75]);
  });

  test("the map cannot be dragged out of sight", () => {
    const lost = keptInView({ x: 1e6, y: -1e6, zoom: 1 }, plan, box);
    expect(lost.x).toBeLessThan(box.width);
    expect(lost.y + plan.height).toBeGreaterThan(0);
  });

  test("fit shows everything", () => {
    const { x, zoom } = fittedView(plan, box);
    expect(x).toBeGreaterThanOrEqual(EDGE - 0.001);
    expect(x + plan.width * zoom).toBeLessThanOrEqual(box.width - EDGE + 0.001);
  });

  test("the first view leaves the corner free when the cards stay readable", () => {
    const wide = planGoalMap(
      node(
        "root",
        many("m", 8, (m) => many(`${m}o`, 1)),
      ),
      everything,
      size,
    );
    const stage = { width: 1088, height: 759 };
    const corner = { width: 220, height: 200 };
    const plain = startView(wide, stage, "root", size, noCorner);
    expect(coversCard(wide, plain, stage, size, corner)).toBe(true);
    const beside = startView(wide, stage, "root", size, corner);
    expect(coversCard(wide, beside, stage, size, corner)).toBe(false);
    expect(beside.zoom).toBeGreaterThan(0.85);
    const low = { width: 928, height: 579 };
    const unchanged = startView(wide, low, "root", size, corner);
    expect(unchanged).toEqual(startView(wide, low, "root", size, noCorner));
    expect(coversCard(wide, unchanged, low, size, corner)).toBe(true);
  });

  test("a visible card does not move the map", () => {
    const view = startView(plan, box, "root", size, noCorner);
    const root = plan.spots.get("root");
    const far = plan.spots.get("a1k0");
    if (!root || !far) throw new Error("no spot");
    expect(viewShowing(view, [root], size, box, noCorner)).toBe(view);
    const moved = viewShowing({ ...view, zoom: 1 }, [far], size, box, noCorner);
    expect(far.x - size.width / 2 + moved.x).toBeGreaterThanOrEqual(EDGE - 0.001);
  });

  test("a shown card is moved out from under the corner controls", () => {
    const card = plan.spots.get("a1k0");
    if (!card) throw new Error("no spot");
    const alone = { ...plan, spots: new Map([[card.id, card]]) };
    const corner = { width: 220, height: 200 };
    const under = {
      zoom: 1,
      x: box.width - EDGE - size.width / 2 - card.x,
      y: box.height - EDGE - size.height - card.y,
    };
    expect(coversCard(alone, under, box, size, corner)).toBe(true);
    const moved = viewShowing(under, [card], size, box, corner);
    expect(coversCard(alone, moved, box, size, corner)).toBe(false);
    expect(card.y + moved.y).toBeGreaterThanOrEqual(EDGE);
  });
});

describe("branches open at first", () => {
  const division = (objectives: number) =>
    ({
      id: "00000000-0000-7000-8000-0000000000d1",
      name: "Operations",
      vision: null,
      achievement: null,
      missions: [{ mission: { id: "m1", number: 1, text: "m1", archived_at: null } }],
      objectives: Array.from({ length: objectives }, (_, i) => ({
        id: `o${i}`,
        name: `o${i}`,
        achievement: null,
        mission: { id: "m1" },
        kpis: [],
      })),
    }) as unknown as GoalTreeDivision;

  test("missions are open only in a small division", () => {
    expect(firstOpenBranches(goalMapRoot(division(3))).size).toBe(2);
    expect(firstOpenBranches(goalMapRoot(division(13))).size).toBe(1);
  });

  test("a card is reached through its parents", () => {
    const root = goalMapRoot(division(3));
    expect(branchesAbove(root, "o2")).toEqual([root.id, "m1"]);
    expect(branchesAbove(root, "gone")).toEqual([]);
  });
});
