import { describe, expect, test } from "bun:test";

import type { KpiSummary } from "../src/api/generated/model/kpiSummary";
import type { Mission } from "../src/api/generated/model/mission";
import type { MissionSummaryItem } from "../src/api/generated/model/missionSummaryItem";
import type { Objective } from "../src/api/generated/model/objective";
import {
  ancestorIdsOf,
  buildGoalTree,
  collapsedGoalNodes,
  defaultGoalLayoutMetrics,
  goalMapAttributionStrip,
  goalMapNodeArea,
  goalNodeId,
  initialGoalViewport,
  isRectInView,
  layoutGoalMap,
  revealChildrenViewport,
  toggleCollapsed,
  withMeasuredHeights,
  type GoalLayout,
} from "../src/features/objectives/goal-map/layout";

const mission = (id: string, number: number | null): Mission => ({
  id,
  number,
  text: `Mission text ${id}`,
  archived_at: number === null ? "2026-01-01T00:00:00Z" : null,
});

const kpi = (id: string): KpiSummary => ({ id, name: `KPI ${id}` }) as KpiSummary;

const objective = (id: string, m: Mission, kpiIds: string[]): Objective =>
  ({ id, name: `Objective ${id}`, mission: m, kpis: kpiIds.map(kpi) }) as unknown as Objective;

const m1 = mission("m1", 1);
const m2 = mission("m2", 2);
const m3 = mission("m3", 3);
const archived = mission("ma", null);

const objectives = [
  objective("o1", m1, ["k1", "k2", "k3"]),
  objective("o2", m1, []),
  objective("o3", m2, ["k4"]),
  objective("o4", archived, ["k5", "k6"]),
];

const tree = () =>
  buildGoalTree({ divisionId: "d1", vision: "Vision text", missions: [m1, m2, m3], objectives });

const heights = new Map([
  ["vision:d1", 82],
  ["mission:m1", 146],
  ["mission:m2", 90],
  ["mission:m3", 70],
  ["mission:ma", 118],
  ["objective:o1", 114],
  ["objective:o2", 90],
  ["objective:o3", 130],
  ["objective:o4", 114],
  ["kpi:k1", 60],
  ["kpi:k2", 110],
  ["kpi:k3", 88],
  ["kpi:k4", 110],
  ["kpi:k5", 60],
  ["kpi:k6", 88],
]);

const layoutWith = (collapsed: ReadonlySet<string>) => layoutGoalMap(tree(), collapsed, heights);

function assertNoColumnOverlap(layout: GoalLayout) {
  const byDepth = new Map<number, GoalLayout["nodes"]>();
  for (const n of layout.nodes) byDepth.set(n.depth, [...(byDepth.get(n.depth) ?? []), n]);
  for (const column of byDepth.values()) {
    const sorted = [...column].sort((a, b) => a.y - b.y);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]!.y).toBeGreaterThanOrEqual(sorted[i - 1]!.y + sorted[i - 1]!.height);
    }
    expect(new Set(column.map((n) => n.x)).size).toBe(1);
  }
}

describe("buildGoalTree", () => {
  test("orders active missions, then archived missions from objectives", () => {
    const root = tree();
    expect(root.id).toBe(goalNodeId.vision("d1"));
    expect(root.children.map((c) => c.id)).toEqual([
      "mission:m1",
      "mission:m2",
      "mission:m3",
      "mission:ma",
    ]);
    expect(root.children[0]!.children.map((c) => c.id)).toEqual(["objective:o1", "objective:o2"]);
    expect(root.children[0]!.children[0]!.children.map((c) => c.id)).toEqual([
      "kpi:k1",
      "kpi:k2",
      "kpi:k3",
    ]);
    expect(root.children[2]!.children).toEqual([]);
  });

  test("follows the mission summary order and attaches its item", () => {
    const summary = [{ mission: m2 }, { mission: m1 }] as MissionSummaryItem[];
    const root = buildGoalTree({
      divisionId: "d1",
      vision: null,
      missions: [m1, m2, m3],
      missionSummary: summary,
      objectives,
    });
    expect(root.children.map((c) => c.id)).toEqual([
      "mission:m2",
      "mission:m1",
      "mission:m3",
      "mission:ma",
    ]);
    const first = root.children[0]!;
    expect(first.kind === "mission" && first.summary).toBe(summary[0]!);
    const third = root.children[2]!;
    expect(third.kind === "mission" && third.summary).toBeNull();
  });
});

describe("layoutGoalMap", () => {
  test("lays out every node in its depth column without overlap", () => {
    const layout = layoutWith(new Set());
    expect(layout.nodes).toHaveLength(1 + 4 + 4 + 6);
    const kinds = new Map(layout.nodes.map((n) => [n.id, n]));
    expect(kinds.get("vision:d1")!.depth).toBe(0);
    expect(kinds.get("mission:m1")!.depth).toBe(1);
    expect(kinds.get("objective:o1")!.depth).toBe(2);
    expect(kinds.get("kpi:k1")!.depth).toBe(3);
    expect(kinds.get("kpi:k1")!.x).toBe(
      3 * (defaultGoalLayoutMetrics.nodeWidth + defaultGoalLayoutMetrics.columnGap),
    );
    assertNoColumnOverlap(layout);
    for (const n of layout.nodes) {
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y + n.height).toBeLessThanOrEqual(layout.height);
      expect(n.x + n.width).toBeLessThanOrEqual(layout.width);
    }
  });

  test("lines every parent up with the top of its first child", () => {
    const layout = layoutWith(new Set());
    const at = new Map(layout.nodes.map((n) => [n.id, n]));
    for (const node of layout.nodes) {
      const firstChild = layout.nodes.find((n) => n.parentId === node.id);
      if (firstChild) expect(firstChild.y).toBe(node.y);
    }
    expect(at.get("kpi:k1")!.y).toBeLessThan(at.get("kpi:k3")!.y);
  });

  test("starts the next branch below the taller of the card and its children", () => {
    const at = new Map(layoutWith(new Set()).nodes.map((n) => [n.id, n]));
    const { rowGap } = defaultGoalLayoutMetrics;
    expect(at.get("objective:o2")!.y).toBe(60 + 110 + 88 + 3 * rowGap);
    const o3 = at.get("objective:o3")!;
    expect(at.get("mission:m3")!.y).toBe(o3.y + 130 + rowGap);
  });

  test("folding or unfolding never moves the card itself or anything above it", () => {
    const open = new Map(layoutWith(new Set()).nodes.map((n) => [n.id, n.y]));
    for (const id of ["mission:m2", "objective:o3", "mission:ma"]) {
      const folded = layoutWith(new Set([id])).nodes;
      const own = folded.find((n) => n.id === id)!;
      expect(own.y).toBe(open.get(id)!);
      for (const node of folded) if (node.y < own.y) expect(node.y).toBe(open.get(node.id)!);
    }
  });

  test("uses a stand-in height until every card is measured", () => {
    const partial = new Map(heights);
    partial.delete("kpi:k2");
    const layout = layoutGoalMap(tree(), new Set(), partial);
    expect(layout.measured).toBe(false);
    const k2 = layout.nodes.find((n) => n.id === "kpi:k2")!;
    expect([k2.measured, k2.height]).toEqual([false, defaultGoalLayoutMetrics.unmeasuredHeight]);
    expect(layoutWith(new Set()).measured).toBe(true);
    assertNoColumnOverlap(layout);
  });

  test("is deterministic", () => {
    const a = layoutWith(new Set(["objective:o1"]));
    const b = layoutWith(new Set(["objective:o1"]));
    const pick = (l: GoalLayout) => l.nodes.map(({ id, x, y }) => ({ id, x, y }));
    expect(pick(a)).toEqual(pick(b));
    expect([a.width, a.height]).toEqual([b.width, b.height]);
  });

  test("folding a node hides all its descendants and their edges", () => {
    const layout = layoutWith(new Set(["mission:m1"]));
    const ids = layout.nodes.map((n) => n.id);
    for (const hidden of ["objective:o1", "objective:o2", "kpi:k1", "kpi:k2", "kpi:k3"]) {
      expect(ids).not.toContain(hidden);
    }
    expect(ids).toContain("objective:o3");
    expect(layout.nodes.some((n) => n.parentId === "mission:m1")).toBe(false);
    const m1Node = layout.nodes.find((n) => n.id === "mission:m1")!;
    expect(m1Node.collapsed).toBe(true);
    expect(m1Node.childCount).toBe(2);
    assertNoColumnOverlap(layout);
  });

  test("folding the vision leaves only the vision", () => {
    const layout = layoutWith(new Set(["vision:d1"]));
    expect(layout.nodes.map((n) => n.id)).toEqual(["vision:d1"]);
    expect(layout.height).toBe(heights.get("vision:d1")!);
  });

  test("a fold mark on a leaf has no effect", () => {
    const open = layoutWith(new Set());
    const marked = layoutWith(new Set(["kpi:k1", "objective:o2"]));
    expect(marked.nodes.map((n) => [n.id, n.y])).toEqual(open.nodes.map((n) => [n.id, n.y]));
    expect(marked.nodes.find((n) => n.id === "objective:o2")!.collapsed).toBe(false);
  });

  test("unfolding restores the original layout", () => {
    const open = layoutWith(new Set());
    const folded = toggleCollapsed(new Set(), "objective:o1");
    const reopened = toggleCollapsed(folded, "objective:o1");
    expect(reopened.size).toBe(0);
    expect(layoutWith(reopened).nodes.map((n) => [n.id, n.y])).toEqual(
      open.nodes.map((n) => [n.id, n.y]),
    );
  });
});

describe("collapsedGoalNodes", () => {
  test("opens with vision and missions open and every objective folded", () => {
    const ids = layoutWith(collapsedGoalNodes(tree(), new Set())).nodes.map((n) => n.id);
    expect(ids).toEqual([
      "vision:d1",
      "mission:m1",
      "objective:o1",
      "objective:o2",
      "mission:m2",
      "objective:o3",
      "mission:m3",
      "mission:ma",
      "objective:o4",
    ]);
  });

  test("a toggle opens an objective and folds a mission", () => {
    const collapsed = collapsedGoalNodes(tree(), new Set(["objective:o3", "mission:m1"]));
    expect(collapsed.has("objective:o3")).toBe(false);
    expect(collapsed.has("mission:m1")).toBe(true);
    expect(collapsed.has("objective:o4")).toBe(true);
  });
});

describe("ancestorIdsOf", () => {
  test("lists every card above a KPI, and nothing for an unknown one", () => {
    expect(ancestorIdsOf(tree(), "kpi:k2")).toEqual(["vision:d1", "mission:m1", "objective:o1"]);
    expect(ancestorIdsOf(tree(), "kpi:unknown")).toEqual([]);
  });
});

describe("withMeasuredHeights", () => {
  test("keeps the same map when nothing changed", () => {
    expect(withMeasuredHeights(heights, [{ id: "kpi:k1", height: 60 }])).toBe(heights);
    const next = withMeasuredHeights(heights, [{ id: "kpi:k1", height: 72 }]);
    expect(next.get("kpi:k1")).toBe(72);
    expect(heights.get("kpi:k1")).toBe(60);
  });
});

describe("initialGoalViewport", () => {
  const focus = { x: 0, y: 400, width: 256, height: 144 };

  test("fits the whole map when it stays readable", () => {
    const v = initialGoalViewport({
      content: { width: 1000, height: 500 },
      container: { width: 1280, height: 700 },
      focus,
    });
    expect(v.zoom).toBe(1);
    expect(v.x).toBe(140);
    expect(v.y).toBe(100);
  });

  test("on a phone opens at a readable zoom with the vision in view", () => {
    const container = { width: 360, height: 600 };
    const v = initialGoalViewport({ content: { width: 1200, height: 2000 }, container, focus });
    expect(v.zoom).toBeGreaterThanOrEqual(0.85);
    expect(isRectInView(focus, v, container)).toBe(true);
  });

  test("a map too tall to fit starts at the top with the first mission beside the vision", () => {
    const container = { width: 1050, height: 480 };
    const layout = layoutWith(new Set());
    const v = initialGoalViewport({
      content: { width: layout.width, height: 10_000 },
      container,
      focus: layout.nodes[0]!,
    });
    expect(isRectInView(layout.nodes[0]!, v, container)).toBe(true);
    expect(isRectInView(layout.nodes[1]!, v, container)).toBe(true);
  });
});

describe("isRectInView", () => {
  test("detects rects outside the container", () => {
    const container = { width: 400, height: 300 };
    const viewport = { x: 0, y: 0, zoom: 1 };
    expect(isRectInView({ x: 10, y: 10, width: 100, height: 100 }, viewport, container)).toBe(true);
    expect(isRectInView({ x: 350, y: 10, width: 100, height: 100 }, viewport, container)).toBe(
      false,
    );
    expect(
      isRectInView(
        { x: 350, y: 10, width: 100, height: 100 },
        { x: -100, y: 0, zoom: 1 },
        container,
      ),
    ).toBe(true);
  });
});

describe("revealChildrenViewport", () => {
  const card = (x: number, y: number) => ({ x, y, width: 256, height: 100 });
  const childrenOf = (parent: { x: number; y: number }, count: number) =>
    Array.from({ length: count }, (_, i) => card(parent.x + 312, parent.y + i * 116));
  const desktop = { width: 1050, height: 480 };

  test("does not pan when the first children are already in view", () => {
    const viewport = { x: 16, y: 16, zoom: 1 };
    const parent = card(0, 0);
    const children = childrenOf(parent, 50);
    expect(revealChildrenViewport({ viewport, container: desktop, parent, children })).toEqual(
      viewport,
    );
  });

  test("pans only as far as the first children need and keeps the card in view", () => {
    const viewport = { x: 0, y: 0, zoom: 1 };
    const parent = card(624, 350);
    const children = childrenOf(parent, 50);
    const next = revealChildrenViewport({ viewport, container: desktop, parent, children });
    expect(isRectInView(parent, next, desktop)).toBe(true);
    for (const child of children.slice(0, 3)) {
      expect(isRectInView(child, next, desktop)).toBe(true);
    }
    expect(next.x).toBe(desktop.width - 16 - (936 + 256));
    expect(next.y).toBe(desktop.height - 16 - (350 + 2 * 116 + 100));
  });

  test("reveals fewer children when three do not fit", () => {
    const container = { width: 1050, height: 260 };
    const parent = card(0, 200);
    const children = childrenOf(parent, 5);
    const next = revealChildrenViewport({
      viewport: { x: 16, y: 0, zoom: 1 },
      container,
      parent,
      children,
    });
    expect(isRectInView(children[0]!, next, container)).toBe(true);
    expect(isRectInView(children[1]!, next, container)).toBe(true);
    expect(isRectInView(parent, next, container)).toBe(true);
  });

  test("on a phone shows the first child and keeps the fold button of the card in view", () => {
    const container = { width: 326, height: 460 };
    const parent = card(0, 0);
    for (const zoom of [0.85, 1, 1.5]) {
      const children = childrenOf(parent, 3);
      const next = revealChildrenViewport({
        viewport: { x: 16, y: 16, zoom },
        container,
        parent,
        children,
      });
      const foldButtonLeft = (parent.x + parent.width - 22) * zoom + next.x;
      expect(foldButtonLeft).toBeGreaterThanOrEqual(0);
      if (zoom < 1) expect(isRectInView(children[0]!, next, container)).toBe(true);
    }
  });
});

describe("goalMapNodeArea", () => {
  const attributionHeight = 16 + 4;

  test("keeps a strip for the attribution below every visible node on a phone", () => {
    const container = { width: 360, height: 600 };
    const area = goalMapNodeArea(container);
    expect(area.width).toBe(360);
    expect(area.height).toBe(600 - goalMapAttributionStrip);
    expect(container.height - area.height).toBeGreaterThanOrEqual(attributionHeight);
  });

  test("opens the phone map with the vision above the attribution strip", () => {
    const container = { width: 360, height: 600 };
    const area = goalMapNodeArea(container);
    const focus = { x: 0, y: 1800, width: 256, height: 144 };
    const v = initialGoalViewport({
      content: { width: 1200, height: 2000 },
      container: area,
      focus,
    });
    expect(isRectInView(focus, v, area)).toBe(true);
    expect((focus.y + focus.height) * v.zoom + v.y).toBeLessThanOrEqual(area.height);
  });

  test("never returns a negative area", () => {
    expect(goalMapNodeArea({ width: 100, height: 10 }).height).toBe(0);
  });
});
