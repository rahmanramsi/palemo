import { describe, expect, test } from "bun:test";

import type { Division } from "../src/api/generated/model/division";
import type { KpiSummary } from "../src/api/generated/model/kpiSummary";
import type { Mission } from "../src/api/generated/model/mission";
import type { Objective } from "../src/api/generated/model/objective";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { ReactFlow, ReactFlowProvider, type NodeTypes } from "@xyflow/react";

import {
  GoalMapActionsContext,
  GoalNode,
  type GoalFlowNode,
  toGoalFlowNodes,
  type GoalMapActions,
} from "../src/features/objectives/goal-map/goal-map-node";
import { buildGoalTree, layoutGoalMap } from "../src/features/objectives/goal-map/layout";
import { settledGoalCards } from "../src/features/objectives/goal-map/motion";
import { SessionProvider } from "../src/app/session";
import { renderHtml } from "./components/render";

const active: Mission = { id: "m1", number: 1, text: "Grow revenue", archived_at: null };
const archived: Mission = {
  id: "m0",
  number: null,
  text: "Old mission",
  archived_at: "2026-01-01T00:00:00Z",
};

const kpi = {
  id: "k1",
  name: "Monthly sales",
  achievement: 40,
  risk_status: "late",
  monitoring: false,
} as KpiSummary;

const objective = (id: string, mission: Mission, kpis: KpiSummary[], canEdit: boolean) =>
  ({
    id,
    name: `Objective ${id}`,
    mission,
    kpis,
    achievement: null,
    risk_status: "not_measured",
    measured_kpi_count: 0,
    scored_kpi_count: 0,
    measured_weight: 0,
    permissions: { can_edit: canEdit, can_delete: false },
  }) as unknown as Objective;

const division = {
  id: "d1",
  vision: "Be the best",
  missions: [active],
} satisfies Pick<Division, "id" | "vision" | "missions">;

const objectives = [objective("o1", active, [kpi], true), objective("o2", archived, [], false)];
const router = createRouter({
  routeTree: createRootRoute(),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});
const noop = () => undefined;

function render(allowed: boolean, collapsed: ReadonlySet<string> = new Set()) {
  const actions: GoalMapActions = {
    canAddMission: allowed,
    canAddObjective: allowed,
    canAddKpi: (o) => allowed && o.permissions?.can_edit === true,
    onAddMission: noop,
    onAddObjective: noop,
    onAddKpi: noop,
    onToggle: noop,
    onFocus: noop,
  };
  const tree = buildGoalTree({
    divisionId: division.id,
    vision: division.vision,
    missions: division.missions,
    objectives,
  });
  const layout = layoutGoalMap(tree, collapsed, new Map());
  type Props = Parameters<typeof GoalNode>[0];
  const props = (n: (typeof layout.nodes)[number]) =>
    ({ id: n.id, type: "goal", data: { layout: n, leaving: false } }) as unknown as Props &
      Pick<GoalFlowNode, "id">;
  return renderHtml(
    <RouterContextProvider router={router as never}>
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <ReactFlowProvider>
            <GoalMapActionsContext value={actions}>
              {layout.nodes.map((n) => (
                <GoalNode key={n.id} {...props(n)} />
              ))}
            </GoalMapActionsContext>
          </ReactFlowProvider>
        </SessionProvider>
      </QueryClientProvider>
    </RouterContextProvider>,
  );
}

const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("GoalMap", () => {
  test("renders vision, missions, objectives and KPIs, with Late only where it applies", () => {
    const html = render(false);
    for (const text of [
      "Be the best",
      "Grow revenue",
      "Old mission",
      "Objective o1",
      "Monthly sales",
    ]) {
      expect(html).toContain(text);
    }
    expect(count(html, "Late<")).toBe(1);
    expect(html).not.toContain("Not measured");
    expect(html).toContain("Archived");
  });

  test("hides every add action without permission", () => {
    const html = render(false);
    expect(html).not.toContain('aria-label="Add mission"');
    expect(html).not.toContain('aria-label="Add objective"');
    expect(html).not.toContain('aria-label="Add KPI"');
  });

  test("shows add actions only where allowed and never on archived missions", () => {
    const html = render(true);
    expect(count(html, 'aria-label="Add mission"')).toBe(1);
    expect(count(html, 'aria-label="Add objective"')).toBe(1);
    expect(count(html, 'aria-label="Add KPI"')).toBe(1);
  });

  test("offers a fold toggle on every node with children", () => {
    const html = render(false);
    expect(count(html, 'aria-expanded="true"')).toBe(4);
    expect(html).toContain('aria-label="Collapse Vision · Missions: 2"');
    expect(html).toContain('aria-label="Collapse Mission 1 · Objectives: 1"');
    expect(html).toContain('aria-label="Collapse Objective o1 · KPIs: 1"');
    expect(html).not.toContain("Collapse Objective o2");
  });

  test("every card that can get children keeps a line anchor before it has any", () => {
    const html = render(false);
    expect(count(html, "react-flow__handle-right")).toBe(5);
    expect(count(html, "react-flow__handle-left")).toBe(5);
  });

  test("a folded node shows an expand toggle and hides its descendants", () => {
    const html = render(false, new Set(["mission:m1"]));
    expect(html).toMatch(/aria-label="Expand Mission 1 · Objectives: 1"[^>]*>1<\/button>/);
    expect(count(html, 'aria-expanded="false"')).toBe(1);
    expect(html).not.toContain("Objective o1");
    expect(html).not.toContain("Monthly sales");
    expect(html).toContain("Old mission");
  });

  test("map nodes receive mouse events while not selectable or draggable", () => {
    const tree = buildGoalTree({
      divisionId: division.id,
      vision: division.vision,
      missions: division.missions,
      objectives,
    });
    const nodes = toGoalFlowNodes(settledGoalCards(layoutGoalMap(tree, new Set(), new Map())));
    const nodeTypes: NodeTypes = { goal: GoalNode };
    const actions: GoalMapActions = {
      canAddMission: true,
      canAddObjective: true,
      canAddKpi: () => true,
      onAddMission: noop,
      onAddObjective: noop,
      onAddKpi: noop,
      onToggle: noop,
      onFocus: noop,
    };
    const html = renderHtml(
      <RouterContextProvider router={router as never}>
        <QueryClientProvider client={new QueryClient()}>
          <SessionProvider>
            <GoalMapActionsContext value={actions}>
              <ReactFlow
                nodes={nodes}
                edges={[]}
                nodeTypes={nodeTypes}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={false}
                width={1280}
                height={800}
              />
            </GoalMapActionsContext>
          </SessionProvider>
        </QueryClientProvider>
      </RouterContextProvider>,
    );
    const wrappers = html.match(/<div[^>]*class="react-flow__node [^"]*"[^>]*>/g) ?? [];
    expect(wrappers.length).toBe(nodes.length);
    for (const wrapper of wrappers) {
      expect(wrapper).toContain("pointer-events:all");
      expect(wrapper).not.toContain("pointer-events:none");
    }
  });
});
