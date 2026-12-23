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

import {
  getListKpisQueryKey,
  getListObjectiveKpisQueryKey,
} from "../src/api/generated/endpoints/kpis/kpis";
import {
  getGetObjectiveQueryKey,
  getListObjectivesQueryKey,
} from "../src/api/generated/endpoints/objectives/objectives";
import { getGetDivisionMissionSummaryQueryKey } from "../src/api/generated/endpoints/organization/organization";
import type { Division } from "../src/api/generated/model/division";
import type { Me } from "../src/api/generated/model/me";
import type { Objective } from "../src/api/generated/model/objective";
import type { ObjectiveDetail } from "../src/api/generated/model/objectiveDetail";
import { meQueryOptions, SessionProvider } from "../src/app/session";
import { DivisionKpisPage } from "../src/features/objectives/components/division-kpis-page";
import { DivisionObjectives } from "../src/features/objectives/components/division-objectives";
import { KpiCount } from "../src/features/objectives/components/objective-cells";
import { ObjectivePage } from "../src/features/objectives/components/objective-page";
import { currentYear } from "../src/features/objectives/year";
import { renderHtml } from "./components/render";

const thisYear = currentYear();
const mission = { id: "m1", number: 1, text: "Grow", archived_at: null };
const division = {
  id: "d1",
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
  active_division_id: "d1",
  memberships: [{ division_id: "d1", role: "staff" }],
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
  const app = createRoute({ getParentRoute: () => root, id: "_app" });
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
    division_id: "d1",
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
      { id: "k1", monitoring: false },
      { id: "k2", monitoring: true },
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

  test("O-01: an objective with only monitoring KPIs still says so", async () => {
    const html = await objectiveHtml({
      achievement: null,
      measured_kpi_count: 0,
      scored_kpi_count: 0,
      measured_weight: 0,
    });
    expect(html).toContain("Monitoring only");
  });

  test("O-02: the KPI count is not a fact", async () => {
    const html = await objectiveHtml();
    expect(html).toContain(">Achievement</dt>");
    expect(html).toContain(">Mission</dt>");
    expect(html).not.toContain(">KPIs</dt>");
    expect(html).not.toContain("1 monitoring");
  });
});

function divisionHtml(risk: { late: number; at_risk: number }, search = "") {
  const filters = new URLSearchParams(search);
  const riskFilter = filters.get("risk");
  const missionFilter = filters.get("mission");
  const query = {
    division_id: "d1",
    year: thisYear,
    limit: 100,
    ...(riskFilter ? { risk: riskFilter as "at_risk" } : {}),
    ...(missionFilter ? { mission_id: missionFilter } : {}),
  };
  const page = { items: [objective() as unknown as Objective], next_cursor: null };
  const Page = () => (
    <DivisionObjectives
      division={division}
      divisionId="d1"
      year={thisYear}
      canCreate={undefined}
      canManage={false}
      canEditMissions={false}
    />
  );
  return renderPage("/division/", `/division${search ? `?${search}` : ""}`, Page, [
    [[...getListObjectivesQueryKey(query), "infinite"], { pages: [page], pageParams: [undefined] }],
    [
      getGetDivisionMissionSummaryQueryKey("d1", { year: thisYear }),
      {
        items: [
          {
            mission,
            objective_count: 25,
            achievement: 80,
            objective_risk: {
              ...risk,
              on_track: 25 - risk.late - risk.at_risk,
              not_measured: 0,
              total: 25,
              monitoring: 0,
            },
            measured_kpi_count: 1,
            scored_kpi_count: 1,
          },
        ],
      },
    ],
  ]);
}

const objectiveCount = (text: string) =>
  `Objectives <span class="font-numeric font-medium text-foreground tabular-nums">${text}</span>`;

describe("division objectives", () => {
  test("D-01: the count shows when nothing is late or at risk", async () => {
    expect(await divisionHtml({ late: 0, at_risk: 0 })).toContain(objectiveCount("25"));
  });

  test("D-01: a late or at-risk text with the total replaces the count", async () => {
    const atRisk = await divisionHtml({ late: 0, at_risk: 18 });
    expect(atRisk).toContain("18 of 25 at risk");
    expect(atRisk).not.toContain(objectiveCount("25"));
    const late = await divisionHtml({ late: 2, at_risk: 0 });
    expect(late).toContain("2 of 25 late");
    expect(late).not.toContain(objectiveCount("25"));
  });

  test("D-01: the count stays while a filter is active", async () => {
    expect(await divisionHtml({ late: 0, at_risk: 3 }, "risk=at_risk")).toContain(
      objectiveCount("3 of 25"),
    );
    expect(await divisionHtml({ late: 0, at_risk: 3 }, "mission=m1")).toContain(
      objectiveCount("25"),
    );
  });

  test("D-02: the table cell has the number, the card keeps the unit", async () => {
    const row = objective() as unknown as Objective;
    expect(renderHtml(<KpiCount objective={row} />)).toContain("2 KPIs");
    const html = await divisionHtml({ late: 0, at_risk: 0 });
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    expect(table).toContain('<span class="font-numeric tabular-nums">2</span>');
    expect(table).not.toContain("2 KPIs");
  });
});

describe("division KPIs", () => {
  test("D-03: the heading is for screen readers only", async () => {
    const html = await renderPage("/division/kpis", "/division/kpis?limit=25", DivisionKpisPage, [
      [
        getListKpisQueryKey({ division_id: "d1", year: thisYear, limit: 25 }),
        { items: [], next_cursor: null, prev_cursor: null },
      ],
    ]);
    expect(html).toContain(`<h2 id="kpis-heading" class="sr-only">KPIs ${thisYear}</h2>`);
  });
});
