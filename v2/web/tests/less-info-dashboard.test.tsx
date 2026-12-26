import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  getGetDashboardOverviewQueryKey,
  getGetDashboardWorkloadQueryKey,
} from "../src/api/generated/endpoints/dashboard/dashboard";
import { getListDivisionsQueryKey } from "../src/api/generated/endpoints/organization/organization";
import type { DashboardDivision } from "../src/api/generated/model/dashboardDivision";
import type { DashboardDivisionSummary } from "../src/api/generated/model/dashboardDivisionSummary";
import type { RiskCounts } from "../src/api/generated/model/riskCounts";
import { meQueryKey } from "../src/api/me-session";
import { SessionProvider } from "../src/app/session";
import { isoWeekOf, shiftIsoWeek } from "../src/features/dashboard/calendar";
import { AsOfLine } from "../src/features/dashboard/components/dashboard-controls";
import { DivisionTopLists } from "../src/features/dashboard/components/division-top-lists";
import { DashboardOverviewPage } from "../src/features/dashboard/components/overview-page";
import { WeekPicker } from "../src/features/dashboard/components/week-picker";
import { DashboardWorkloadPage } from "../src/features/dashboard/components/workload-page";
import {
  byScoreThenName,
  HUNDRED_PERCENT_MARK,
  scoreBarShares,
} from "../src/features/dashboard/division-score";
import { addDays, todayInZone } from "../src/shared/lib/org-date";
import { LOOKUP_LIMIT } from "../src/shared/lookups/divisions";

const ZONE = "Pacific/Kiritimati";
const today = todayInZone(ZONE);
const year = Number(today.slice(0, 4));
const week = isoWeekOf(today);

const me = {
  user: { id: "u1", name: "Rina" },
  tenant: { id: "t1", name: "Palemo", timezone: ZONE },
  tenant_role: "manager",
  active_division_id: "d1",
  memberships: [],
  permissions: { view_dashboard: true },
};

async function renderPage(node: ReactNode, seed: [readonly unknown[], unknown][] = []) {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const queryClient = new QueryClient();
  queryClient.setQueryData(meQueryKey(), me);
  for (const [key, value] of seed) queryClient.setQueryData(key, value);
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({ getParentRoute: () => root, id: "_app", component: Outlet });
  const page = (path: string) =>
    createRoute({
      getParentRoute: () => app,
      path,
      validateSearch: () => ({ limit: 25 }),
      component: () => node,
    });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page("/overview/"), page("/workload")])]),
    history: createMemoryHistory({
      initialEntries: [
        seed.some(([, v]) => v === workload) ? "/workload?limit=25" : "/overview?limit=25",
      ],
    }),
  });
  await router.load();
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <RouterProvider router={router as never} />
        </SessionProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
}

const visible = (html: string) =>
  html.replace(/<(span|h2|caption)[^>]*class="[^"]*sr-only[^"]*"[^>]*>.*?<\/\1>/g, "");

const counts = (over: Partial<RiskCounts> = {}): RiskCounts => ({
  on_track: 0,
  at_risk: 0,
  late: 0,
  not_measured: 0,
  monitoring: 0,
  total: 0,
  ...over,
});

const workload = {
  division: { id: "d1", name: "Operations" },
  week,
  totals: { done: 4, open: 5, overdue: 6 },
  people: [],
  truncated: false,
};

describe("as of date", () => {
  const line = (as_of: string) =>
    renderPage(<AsOfLine data={{ as_of, year, year_elapsed_percent: 50 }} />);

  test("today in the organisation time zone is hidden and keeps its height", async () => {
    const html = await line(today);
    expect(html).not.toContain("As of");
    expect(html).toContain("min-h-6");
  });

  test("another date is shown", async () => {
    expect(await line(addDays(today, -1))).toContain("As of");
  });
});

const summary = (
  name: string,
  over: Partial<DashboardDivisionSummary> = {},
): DashboardDivisionSummary => ({
  division: { id: name, name } as DashboardDivisionSummary["division"],
  objective_achievement: 87,
  score: 102,
  project_points: 15,
  projects_on_time: 6,
  projects_counted: 8,
  objectives: counts(),
  kpis: counts(),
  projects: counts(),
  ...over,
});

const overviewPage = (divisions: DashboardDivisionSummary[]) =>
  renderPage(<DashboardOverviewPage />, [
    [
      getGetDashboardOverviewQueryKey({ year }),
      {
        year,
        as_of: today,
        year_elapsed_percent: 50,
        divisions,
        truncated: false,
      },
    ],
  ]);

describe("performance", () => {
  test("the table caption names the year for screen readers only", async () => {
    const html = await overviewPage([summary("Operations")]);
    expect(html).toContain(`>Divisions ${year}<`);
    expect(visible(html)).not.toContain(`>Divisions ${year}<`);
  });

  test("the final score is shown with its two parts", async () => {
    const html = await overviewPage([summary("Operations")]);
    expect(html).toContain("102%");
    expect(html).toContain("87%");
    expect(html).toContain("+15 · ");
    expect(html).toContain("6 of 8 on time");
    expect(html).toContain("Final score 102%: KPI achievement 87%, project points +15");
  });

  test("without a measured KPI there is no score, bar or legend", async () => {
    const html = await overviewPage([
      summary("Operations", { objective_achievement: null, score: null }),
    ]);
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("+15");
    expect(html).toContain("6 of 8 on time");
    expect(html).not.toContain("Project points");
  });

  test("the highest score comes first and a missing score last", async () => {
    const rows = [
      summary("A", { score: null }),
      summary("B", { score: 60 }),
      summary("D", { score: 110 }),
      summary("C", { score: 110 }),
    ];
    expect(rows.toSorted(byScoreThenName).map((d) => d.division.name)).toEqual([
      "C",
      "D",
      "B",
      "A",
    ]);
  });

  test("the bar keeps its scale above 100%", () => {
    const top = scoreBarShares(120, 140);
    expect(top.kpi + top.projects).toBeCloseTo(100);
    expect(top.kpi).toBeGreaterThan(HUNDRED_PERCENT_MARK);
    expect(scoreBarShares(0, 0)).toEqual({ kpi: 0, projects: 0 });
  });

  test("late and at-risk counts link to the matching lists", async () => {
    const html = await overviewPage([
      summary("d1", { kpis: counts({ late: 1, at_risk: 2 }), projects: counts({ late: 3 }) }),
    ]);
    expect(html).toMatch(/href="\/division\/kpis\?[^"]*risk=late/);
    expect(html).toMatch(/href="\/division\/kpis\?[^"]*risk=at_risk/);
    expect(html).toContain("2 KPIs at risk");
    expect(html).toMatch(/href="\/projects\?[^"]*risk=late/);
    expect(html).toContain("3 projects late");
  });
});

describe("top lists", () => {
  const division = (over: Partial<DashboardDivision>): DashboardDivision => ({
    division: { id: "d1", name: "Operations" } as DashboardDivision["division"],
    year,
    as_of: today,
    year_elapsed_percent: 50,
    objective_achievement: null,
    objectives: counts(),
    kpis: counts(),
    projects: counts(),
    overdue_task_count: 0,
    top_objectives: [],
    top_kpis: [],
    top_projects: [],
    top_overdue_tasks: [],
    kpis_needing_checkin: 0,
    measured_kpi_count: 0,
    scored_kpi_count: 0,
    kpis_checkin_overdue: 0,
    ...over,
  });
  const lists = (over: Partial<DashboardDivision>) =>
    renderPage(
      <DivisionTopLists
        data={division(over)}
        query={{ error: null, isPending: false, isPlaceholderData: false, refetch: () => null }}
      />,
    );

  test("a link that gives the total replaces the shown count", async () => {
    const html = await lists({
      objectives: counts({ total: 30, at_risk: 19 }),
      kpis: counts({ total: 40, late: 18 }),
      projects: counts({ total: 20, at_risk: 17 }),
      overdue_task_count: 16,
    });
    expect(html).toContain("All at risk (19)");
    expect(html).toContain("All late (18)");
    expect(html).toContain("All at risk (17)");
    expect(html).toContain("All overdue tasks (16)");
    expect(html).not.toContain("shown");
  });

  test("the shown count stays when no single link gives the total", async () => {
    const both = counts({ total: 30, at_risk: 14, late: 5 });
    const html = await lists({ objectives: both, kpis: both, projects: both });
    expect(html.match(/0 of 19 shown/g)).toHaveLength(3);
  });
});

describe("workload", () => {
  const picker = (value: string) =>
    renderPage(<WeekPicker week={value} currentWeek={week} onChange={() => undefined} />);

  test("the current week has no This week button and no week number", async () => {
    const html = await picker(week);
    expect(html).not.toContain("This week");
    expect(html).not.toMatch(/Week \d/);
    expect(html).toContain(String(year));
  });

  test("another week offers This week", async () => {
    const html = await picker(shiftIsoWeek(week, 1));
    expect(html).toContain("This week");
    expect(html).not.toContain('disabled=""');
  });

  test("only Overdue has help", async () => {
    const html = await renderPage(<DashboardWorkloadPage />, [
      [
        getListDivisionsQueryKey({ limit: LOOKUP_LIMIT }),
        {
          items: [
            {
              id: "d1",
              name: "Operations",
              member_count: 1,
              permissions: { can_view_dashboard: true },
            },
          ],
          next_cursor: null,
        },
      ],
      [getGetDashboardWorkloadQueryKey({ division_id: "d1", week }), workload],
    ]);
    expect(html).toContain(">6<");
    expect(html).toContain('aria-label="About Overdue"');
    expect(html).not.toContain('aria-label="About Done"');
    expect(html).not.toContain('aria-label="About Due this week"');
  });
});
