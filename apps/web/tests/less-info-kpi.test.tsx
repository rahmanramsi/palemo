import { describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { ReactNode } from "react";

import { getGetKpiQueryKey } from "../src/api/generated/endpoints/kpis/kpis";
import { getGetObjectiveQueryKey } from "../src/api/generated/endpoints/objectives/objectives";
import { getListTasksQueryKey } from "../src/api/generated/endpoints/tasks/tasks";
import type { Kpi } from "../src/api/generated/model/kpi";
import type { KpiCheckin } from "../src/api/generated/model/kpiCheckin";
import type { KpiPeriodValue } from "../src/api/generated/model/kpiPeriodValue";
import { SessionProvider } from "../src/app/session";
import { KpiCard } from "../src/features/objectives/components/kpi-cells";
import { KpiDetailPage } from "../src/features/objectives/components/kpi-detail-page";
import { countsUpToTarget, kpiActualFacts } from "../src/features/objectives/components/kpi-view";
import {
  expectedMatchesTarget,
  KpiPeriodsTable,
  recordedByPic,
  recorderName,
  startedPeriods,
} from "../src/features/objectives/components/kpi-periods-table";
import { currentYear } from "../src/features/objectives/year";
import { renderHtml } from "./components/render";
import { ShellOutlet } from "./components/shell-outlet";

const KPI_ID = "01900000-0000-7000-8000-000000000001";
const OBJECTIVE_ID = "01900000-0000-7000-8000-000000000002";
const pic = { id: "u1", name: "Rina" };
const other = { id: "u2", name: "Budi" };

const checkinBy = (created: typeof pic | null, updatedBy: string): KpiCheckin =>
  ({
    id: "c1",
    created_by: created?.id ?? "gone",
    created_by_user: created,
    updated_by: updatedBy,
    updated_at: "2026-02-03T03:00:00Z",
    value: 72,
    note: null,
    evidence_count: 0,
    feedback_count: 0,
    version: 1,
  }) as unknown as KpiCheckin;

const periodsOf = (
  year: number,
  checkin: KpiCheckin | null = null,
  expected: (month: number) => number = () => 95,
): KpiPeriodValue[] =>
  Array.from({ length: 12 }, (_, i) => {
    const label = `${year}-${String(i + 1).padStart(2, "0")}`;
    return {
      period: { label, start: `${label}-01`, end: `${label}-28` },
      completed: false,
      can_checkin: true,
      checkin: i === 0 ? checkin : null,
      expected: expected(i + 1),
      actual_to_date: null,
    } as KpiPeriodValue;
  });

const kpiOf = (patch: Partial<Kpi> = {}): Kpi =>
  ({
    id: KPI_ID,
    objective_id: OBJECTIVE_ID,
    division_id: "d1",
    name: "Tickets on time",
    unit: "%",
    direction: "higher_better",
    aggregation: "average",
    frequency: "monthly",
    actual_source: "checkins",
    weight: 50,
    pics: [pic],
    actual: null,
    achievement: null,
    risk_status: "not_measured",
    monitoring: false,
    target_value: 95,
    baseline_value: 0,
    tasks_total: 0,
    has_tasks: false,
    checkin_overdue: false,
    checkin_due: false,
    needs_checkin: false,
    due_period_start: null,
    last_checkin_at: null,
    last_checkin_period: null,
    trend: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    version: 1,
    ...patch,
  }) as Kpi;

const measured = (patch: Partial<Kpi> = {}) =>
  kpiOf({
    actual: 72,
    achievement: 76,
    risk_status: "late",
    last_checkin_at: "2026-02-03T03:00:00Z",
    last_checkin_period: { label: "2026-01", start: "2026-01-01", end: "2026-01-31" },
    ...patch,
  });

async function renderPage(
  component: () => ReactNode,
  seed: (client: QueryClient) => void = () => undefined,
) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  seed(client);
  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: "_app", component: ShellOutlet });
  const page = createRoute({ getParentRoute: () => app, path: "/kpis/$kpiId", component });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: [`/kpis/${KPI_ID}`] }),
  });
  await router.load();
  return renderHtml(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <RouterProvider router={router as never} />
      </SessionProvider>
    </QueryClientProvider>,
  );
}

const detail = (kpi: Kpi, { year = currentYear(), tasks }: DetailOptions = {}) =>
  renderPage(KpiDetailPage, (client) => {
    client.setQueryData(getGetKpiQueryKey(kpi.id), kpi);
    client.setQueryData(getGetObjectiveQueryKey(OBJECTIVE_ID), {
      id: OBJECTIVE_ID,
      name: "Reliable service",
      year,
      division_id: "d1",
      division_name: "Operations",
      permissions: { can_manage_kpis: false },
    });
    if (tasks)
      client.setQueryData(
        [...getListTasksQueryKey({ division_id: "d1", kpi_id: kpi.id, limit: 10 }), "infinite"],
        {
          pages: [{ items: tasks, next_cursor: null, prev_cursor: null }],
          pageParams: [undefined],
        },
      );
  });
type DetailOptions = { year?: number; tasks?: never[] };

describe("KPI detail", () => {
  test("K-01: the target names the year of the objective", async () => {
    const lastYear = currentYear() - 1;
    expect(await detail(kpiOf())).toContain(`>Target ${currentYear()}</dt>`);
    expect(await detail(kpiOf(), { year: lastYear })).toContain(`>Target ${lastYear}</dt>`);
  });

  test("a closed year is marked only when nothing can be changed", async () => {
    const lastYear = { year: currentYear() - 1 };
    expect(await detail(kpiOf(), lastYear)).toContain("Closed year · View only");
    const editable = kpiOf({ permissions: { can_edit: true } as Kpi["permissions"] });
    expect(await detail(editable, lastYear)).not.toContain("Closed year");
    expect(await detail(kpiOf())).not.toContain("Closed year");
  });

  test("the list beside it holds the KPIs of the objective", async () => {
    const html = await detail(kpiOf());
    expect(html).toContain('aria-label="Reliable service"');
    expect(html).toContain("data-list-reader");
  });

  test("of the target only when the actuals add up to it", () => {
    const sum = { aggregation: "sum", direction: "higher_is_better" } as const;
    expect(countsUpToTarget(kpiOf(sum))).toBe(true);
    expect(countsUpToTarget(kpiOf({ ...sum, baseline_value: 10 }))).toBe(false);
    expect(countsUpToTarget(kpiOf({ ...sum, direction: "lower_is_better" }))).toBe(false);
    expect(countsUpToTarget(kpiOf({ ...sum, aggregation: "latest" }))).toBe(false);
  });

  test("K-02: the entry date is only a tooltip on the last actual", async () => {
    const html = await detail(measured());
    expect(html).toContain(">Last actual</dt>");
    expect(html).toMatch(/title="Entered [^"]+"/);
    expect(html).not.toMatch(/>Entered /);
  });

  test("K-06 and K-07: empty facts wait for the first actual", async () => {
    const empty = await detail(kpiOf());
    expect(empty).not.toContain("No actuals yet");
    expect(empty).toContain(">Achievement </span>–");
    expect(empty).not.toContain("Actual to date: ");
    expect(empty).not.toContain(">Last actual</dt>");
    expect(empty).not.toContain("Not measured");
    expect(empty).toContain(`>Target ${currentYear()}</dt>`);
    expect(empty).toContain(">Person in charge</dt>");
    const filled = await detail(measured());
    expect(filled).toContain(">Achievement </span>76%");
    expect(filled).toContain("Actual to date: ");
  });

  test("K-07: a missing actual stays when nothing else on the page says so", () => {
    const fromTasks = { actual_source: "tasks_done" } as const;
    expect(kpiActualFacts(kpiOf(fromTasks)).actual).toBe(false);
    expect(kpiActualFacts(kpiOf({ ...fromTasks, monitoring: true })).actual).toBe(true);
    expect(kpiActualFacts(kpiOf({ monitoring: true })).actual).toBe(false);
  });

  test("K-08: the tasks section follows the count and the create right", async () => {
    const hidden = await detail(kpiOf());
    expect(hidden).not.toContain("kpi-tasks-heading");
    const creator = await detail(
      kpiOf({ permissions: { can_create_tasks: true } as Kpi["permissions"] }),
      { tasks: [] },
    );
    expect(creator).toContain("kpi-tasks-heading");
    expect(creator).toContain("Create task");
    expect(creator).not.toContain("No tasks yet");
    const mismatch = await detail(kpiOf({ has_tasks: true, tasks_total: 2 }), { tasks: [] });
    expect(mismatch).toContain("No tasks yet");
  });

  test("K-09: monitoring only is a property of the KPI", async () => {
    const html = await detail(measured({ monitoring: true, risk_status: "not_measured" }));
    expect(html).toContain("Monitoring only");
    expect(html).not.toContain("Not scored");
    expect(html).not.toContain("How to read");
  });

  test("Late shows beside the title only when the KPI is late", async () => {
    expect(await detail(measured())).toContain("Late<");
    for (const status of ["on_track", "not_measured"] as const) {
      const html = await detail(measured({ risk_status: status }));
      expect(html).not.toContain("Late<");
      expect(html).not.toContain("On track");
    }
  });
});

describe("KPI periods", () => {
  const table = (kpi: Kpi) =>
    renderPage(() => <KpiPeriodsTable kpi={kpi} canCheckin={false} onCheckin={() => undefined} />);

  test("K-03: only a recorder who is certainly a PIC is hidden", () => {
    const kpi = kpiOf();
    expect(recordedByPic(kpi, checkinBy(pic, pic.id))).toBe(true);
    expect(recordedByPic(kpi, checkinBy(other, other.id))).toBe(false);
    expect(recordedByPic(kpi, checkinBy(pic, other.id))).toBe(false);
    expect(recordedByPic(kpi, checkinBy(null, pic.id))).toBe(false);
    expect(recordedByPic(kpiOf({ pics: [] }), checkinBy(pic, pic.id))).toBe(false);
  });

  test("K-03: a correction by someone else does not name the PIC", async () => {
    const kpi = kpiOf();
    expect(recorderName(kpi, checkinBy(pic, other.id))).toBeUndefined();
    expect(recorderName(kpi, checkinBy(other, other.id))).toBe("Budi");
    expect(recorderName(kpi, checkinBy(other, pic.id))).toBe("Budi");
    const periods = periodsOf(currentYear() + 1, checkinBy(pic, other.id));
    const html = await table(kpiOf({ periods }));
    expect(html).toContain(">Recorded <");
    expect(html).not.toContain("Rina");
  });

  test("K-03: table and card show another recorder with the date", async () => {
    const year = currentYear() + 1;
    const own = await table(kpiOf({ periods: periodsOf(year, checkinBy(pic, pic.id)) }));
    expect(own).not.toContain(">Recorded <");
    expect(own).not.toContain("Rina");
    const foreign = await table(kpiOf({ periods: periodsOf(year, checkinBy(other, other.id)) }));
    expect(foreign).toContain(">Recorded <");
    expect(foreign.split(">Budi<").length - 1).toBe(2);
  });

  test("K-04: Expected is hidden only when every period equals the target", async () => {
    const year = currentYear();
    const same = kpiOf({ periods: periodsOf(year) });
    const lastDiffers = kpiOf({ periods: periodsOf(year, null, (m) => (m === 12 ? 96 : 95)) });
    const sameButNotTarget = kpiOf({ periods: periodsOf(year), target_value: 90 });
    expect(expectedMatchesTarget(same)).toBe(true);
    expect(expectedMatchesTarget(lastDiffers)).toBe(false);
    expect(expectedMatchesTarget(sameButNotTarget)).toBe(false);
    expect(await table(same)).not.toContain("Expected");
    const shown = await table(lastDiffers);
    expect(shown).toContain(">Expected</th>");
    expect(shown).toContain(">Expected</dt>");
  });

  test("only periods that are open for this user can be recorded or corrected", async () => {
    const year = currentYear() - 1;
    const periods = periodsOf(year, checkinBy(pic, pic.id)).map((p, i) => ({
      ...p,
      can_checkin: i === 11,
    }));
    const html = await renderPage(() => (
      <KpiPeriodsTable kpi={kpiOf({ periods })} canCheckin onCheckin={() => undefined} />
    ));
    expect(html).toContain(`Record actual for Dec ${year}`);
    expect(html).not.toContain(`Record actual for Nov ${year}`);
    expect(html).not.toContain(`Edit actual for Jan ${year}`);
  });

  test("K-05: periods that have not started are left out", () => {
    const periods = periodsOf(2026);
    expect(startedPeriods(periods, "2026-05-10")).toHaveLength(5);
    expect(startedPeriods(periods, "2026-12-23")).toHaveLength(12);
    expect(startedPeriods(periods, "2025-12-23").map((p) => p.period.label)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
  });

  test("K-05: a future period with an actual stays", () => {
    const periods = periodsOf(2026).map((p, i) =>
      i === 7 ? { ...p, checkin: checkinBy(pic, pic.id) } : p,
    );
    expect(startedPeriods(periods, "2026-02-10").map((p) => p.period.label)).toEqual([
      "2026-01",
      "2026-02",
      "2026-08",
    ]);
  });

  test("K-05: the button shows only when periods are hidden", async () => {
    const all = periodsOf(currentYear() + 1);
    expect(await table(kpiOf({ periods: all }))).toContain("Show all periods (12)");
    expect(await table(kpiOf({ periods: all.slice(0, 3) }))).not.toContain("Show all periods");
  });
});

describe("KPI card", () => {
  test("a monitoring KPI is empty, with a text for screen readers", async () => {
    const html = await renderPage(() => (
      <KpiCard kpi={kpiOf({ monitoring: true, risk_status: "late" })} />
    ));
    expect(html).toContain('<span class="sr-only">Not scored</span>');
    expect(html).not.toContain("Monitoring");
    expect(html).not.toContain("Late<");
  });

  test("Late follows the name, and nothing replaces it otherwise", async () => {
    expect(await renderPage(() => <KpiCard kpi={measured()} />)).toContain("Late<");
    const html = await renderPage(() => <KpiCard kpi={kpiOf()} />);
    expect(html).not.toContain("Late<");
    expect(html).not.toContain("Not measured");
  });
});
