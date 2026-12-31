import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, test } from "bun:test";
import type { ComponentType } from "react";

import { getListObjectiveKpisQueryKey } from "../src/api/generated/endpoints/kpis/kpis";
import {
  getGetGoalTreeQueryKey,
  getGetObjectiveQueryKey,
} from "../src/api/generated/endpoints/objectives/objectives";
import { getGetDivisionQueryKey } from "../src/api/generated/endpoints/organization/organization";
import type { Division } from "../src/api/generated/model/division";
import type { Me } from "../src/api/generated/model/me";
import type { ObjectiveDetail } from "../src/api/generated/model/objectiveDetail";
import { meQueryOptions, SessionProvider } from "../src/app/session";
import { ObjectivePage } from "../src/features/objectives/components/objective-page";
import { GoalsPage } from "../src/features/objectives/goals/goals-page";
import { currentYear } from "../src/features/objectives/year";
import { renderHtml } from "./components/render";
import { ShellOutlet } from "./components/shell-outlet";

const DIVISION_ID = "01900000-0000-7000-8000-0000000000d1";
const thisYear = currentYear();
const mission = { id: "m1", number: 1, text: "Grow", archived_at: null };
const division = {
  id: DIVISION_ID,
  name: "Operations",
  archived_at: null,
  member_count: 2,
  team_count: 0,
  objective_count: 25,
  missions: [mission],
  vision: null,
  supervisors: [],
  permissions: {},
  version: 1,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
} as unknown as Division;
const me = {
  user: { id: "u1", name: "Ana" },
  tenant: { id: "t1", name: "Acme", timezone: "Asia/Jakarta" },
  tenant_role: null,
  active_division_id: DIVISION_ID,
  memberships: [{ division_id: DIVISION_ID, role: "staff" }],
  permissions: {},
} as unknown as Me;

async function renderPage(
  routePath: string,
  url: string,
  Page: ComponentType,
  data: [readonly unknown[], unknown][],
): Promise<string> {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(meQueryOptions.queryKey, me);
  for (const [key, value] of data) client.setQueryData(key, value);
  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: "_app", component: ShellOutlet });
  const page = createRoute({ getParentRoute: () => app, path: routePath, component: Page });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  await router.load();
  const html = renderHtml(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <RouterProvider router={router as never} />
      </SessionProvider>
    </QueryClientProvider>,
  );
  if (html === "") throw new Error(`${url} rendered nothing`);
  return html;
}

function objective(over: Partial<ObjectiveDetail> = {}): ObjectiveDetail {
  return {
    id: "o1",
    division_id: DIVISION_ID,
    division_name: "Operations",
    activity_version: 1,
    year: thisYear,
    name: "Faster delivery",
    description: null,
    achievement: 80,
    mission,
    risk: "on_track",
    risk_status: "on_track",
    kpis: [
      {
        id: "k1",
        name: "Sales",
        unit: "%",
        actual: 40,
        target_value: 80,
        monitoring: false,
        pics: [],
      },
      {
        id: "k2",
        name: "Visits",
        unit: "",
        actual: null,
        target_value: null,
        monitoring: true,
        pics: [{ id: "u1", name: "Ana" }],
      },
    ],
    version: 1,
    created_by: "u1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    people: [],
    permissions: {},
    created_by_user: null,
    knowledge_links: [],
    measured_kpi_count: 1,
    scored_kpi_count: 1,
    measured_weight: 100,
    ...over,
  } as unknown as ObjectiveDetail;
}

function objectiveHtml(over: Partial<ObjectiveDetail> = {}) {
  return renderPage("/objectives/$objectiveId/", "/objectives/o1", ObjectivePage, [
    [getGetObjectiveQueryKey("o1"), objective(over)],
    [
      getListObjectiveKpisQueryKey("o1", { limit: 50 }),
      { items: [], next_cursor: null, prev_cursor: null },
    ],
  ]);
}

const yearText = (year: number) => `<span class="font-numeric tabular-nums">${year}</span>`;

describe("objective detail", () => {
  test("K-01: only a year other than the current one shows", async () => {
    expect(await objectiveHtml()).not.toContain(yearText(thisYear));
    expect(await objectiveHtml({ year: thisYear - 1 })).toContain(yearText(thisYear - 1));
    expect(await objectiveHtml({ year: thisYear + 1 })).toContain(yearText(thisYear + 1));
  });

  test("O-01: coverage shows only when a scored KPI is not measured", async () => {
    const complete = await objectiveHtml();
    expect(complete).toContain("Faster delivery");
    expect(complete).not.toContain("Measured 1 of");
    const partial = await objectiveHtml({ scored_kpi_count: 2, measured_weight: 60 });
    expect(partial).toContain("Measured 1 of 2 KPIs (weight 60%)");
    const none = await objectiveHtml({ measured_kpi_count: 0, measured_weight: 0 });
    expect(none).toContain("Measured 0 of 1 KPI (weight 0%)");
  });

  test("O-01: an objective with only monitoring KPIs has an empty achievement", async () => {
    const html = await objectiveHtml({
      achievement: null,
      measured_kpi_count: 0,
      scored_kpi_count: 0,
      measured_weight: 0,
    });
    expect(html).toContain("–");
    expect(html).not.toContain("Monitoring only");
  });

  test("O-02: the KPI count is not a fact", async () => {
    const html = await objectiveHtml();
    expect(html).toContain('aria-label="Achievement"');
    expect(html).toContain("1 · Grow");
    expect(html).not.toContain(">KPIs</dt>");
    expect(html).not.toContain("1 monitoring");
  });
});

function goalsHtml(search = "") {
  const tree = {
    year: thisYear,
    truncated: false,
    divisions: [
      {
        id: DIVISION_ID,
        name: "Operations",
        vision: null,
        achievement: 80,
        permissions: {},
        loaded: true,
        truncated: false,
        objective_count: 1,
        kpi_count: 2,
        missions: [{ mission, objective_count: 1, kpi_count: 2, achievement: 80 }],
        objectives: [objective()],
      },
    ],
  };
  return renderPage("/division/", `/division${search}`, GoalsPage, [
    [getGetDivisionQueryKey(DIVISION_ID), division],
    [getGetGoalTreeQueryKey({ year: thisYear, division_id: DIVISION_ID }), tree],
  ]);
}

describe("division goals", () => {
  test("the table links every mission, objective and KPI", async () => {
    const html = await goalsHtml();
    expect(html).toContain('aria-label="Division goals"');
    for (const key of ["mission.m1", "objective.o1", "kpi.k1", "kpi.k2"])
      expect(html).toContain(`data-goal-title="${key}"`);
  });

  test("a filter keeps the path to the matching KPIs", async () => {
    const html = await goalsHtml("?without_pic=true");
    expect(html).toContain('data-goal-title="mission.m1"');
    expect(html).toContain('data-goal-title="kpi.k1"');
    expect(html).not.toContain('data-goal-title="kpi.k2"');
  });

  test("grouped without missions only KPIs are listed", async () => {
    const html = await goalsHtml("?group=kpi");
    expect(html).toContain('data-goal-title="kpi.k1"');
    expect(html).not.toContain('data-goal-title="objective.o1"');
  });
});
