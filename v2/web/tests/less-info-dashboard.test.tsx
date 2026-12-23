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
import type { RiskCounts } from "../src/api/generated/model/riskCounts";
import { meQueryKey } from "../src/api/me-session";
import { SessionProvider } from "../src/app/session";
import { isoWeekOf, shiftIsoWeek } from "../src/features/dashboard/calendar";
import { AsOfLine } from "../src/features/dashboard/components/dashboard-controls";
import { DivisionTopLists } from "../src/features/dashboard/components/division-top-lists";
import { DashboardOverviewPage } from "../src/features/dashboard/components/overview-page";
import { RiskTile } from "../src/features/dashboard/components/risk-counts";
import { WeekPicker } from "../src/features/dashboard/components/week-picker";
import { DashboardWorkloadPage } from "../src/features/dashboard/components/workload-page";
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
    createRoute({ getParentRoute: () => app, path, component: () => node });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page("/overview/"), page("/workload")])]),
    history: createMemoryHistory({
      initialEntries: [seed.some(([, v]) => v === workload) ? "/workload" : "/overview"],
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

describe("risk tile", () => {
  test("on-track and monitoring counts are not shown", async () => {
    const html = await renderPage(
      <RiskTile
        label="KPIs"
        monitoring
        counts={counts({ total: 9, on_track: 7, not_measured: 2, monitoring: 2 })}
      />,
    );
    expect(html).toContain(">9<");
    expect(html).not.toContain("min-h-[8.5rem]");
    expect(html).not.toMatch(/on track|monitoring|not measured/);
  });

  test("late, at risk and not measured stay", async () => {
    const html = await renderPage(
      <RiskTile
        label="KPIs"
        monitoring
        counts={counts({ total: 12, late: 1, at_risk: 2, not_measured: 9, monitoring: 5 })}
      />,
    );
    expect(html).toContain("1 late");
    expect(html).toContain("2 at risk");
    expect(html).toContain("4 not measured yet");
  });
});

describe("performance headings", () => {
  test("the year and the divisions heading are for screen readers only", async () => {
    const overview = {
      year,
      as_of: today,
      year_elapsed_percent: 50,
      totals: { objectives: counts(), kpis: counts(), projects: counts() },
      divisions: [],
      truncated: false,
    };
    const html = await renderPage(<DashboardOverviewPage />, [
      [getGetDashboardOverviewQueryKey({ year }), overview],
    ]);
    expect(html).toContain(`Objectives <span class="sr-only">${year}</span>`);
    expect(html).toContain(`KPIs <span class="sr-only">${year}</span>`);
    expect(html).toMatch(
      new RegExp(`<h2 id="divisions-heading" class="sr-only">Divisions ${year}`),
    );
    expect(html).toContain('aria-labelledby="divisions-heading"');
    expect(visible(html)).not.toContain(`Divisions ${year}`);
  });
});

describe("top lists", () => {
  const division = (over: Partial<DashboardDivision>): DashboardDivision => ({
    division: { id: "d1", name: "Operations" } as DashboardDivision["division"],
    year,
    as_of: today,
    year_elapsed_percent: 50,
    objective_achievement: null,
    kpi_achievement: null,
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
