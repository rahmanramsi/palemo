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
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { getGetProjectQueryKey } from "../src/api/generated/endpoints/projects/projects";
import type { Project } from "../src/api/generated/model/project";
import type { ProjectDetail } from "../src/api/generated/model/projectDetail";
import type { Task } from "../src/api/generated/model/task";
import { SessionProvider } from "../src/app/session";
import { ProjectDetailPage } from "../src/features/projects/components/project-detail-page";
import { ProjectsPage } from "../src/features/projects/components/projects-page";

const projectId = "01900000-0000-7000-8000-000000000001";
const divisionId = "01900000-0000-7000-8000-000000000002";
const rina = { id: "01900000-0000-7000-8000-000000000003", name: "Rina" };

const base: ProjectDetail = {
  id: projectId,
  division_id: divisionId,
  name: "Launch",
  description: null,
  status: "active",
  risk: "on_track",
  start_date: "2026-12-01",
  finish_date: "2026-12-31",
  template_id: null,
  tasks_total: 8,
  tasks_done: 2,
  has_tasks: true,
  progress: 25,
  completed_at: null,
  finish_date_passed: false,
  version: 1,
  created_by: rina.id,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  people: [],
  pics: [],
  created_by_user: rina,
  status_changed_at: null,
  status_changed_by: null,
  status_reason: null,
  knowledge_links: [],
};

const baseTask: Task = {
  id: "01900000-0000-7000-8000-000000000004",
  division_id: divisionId,
  kpi_id: null,
  project_id: projectId,
  title: "Prepare",
  description: null,
  status: "todo",
  priority: "medium",
  number: 1,
  key: "OPE-1",
  assignee_id: null,
  assignee: null,
  assignees: [],
  start_date: null,
  due_date: null,
  position: 1,
  attachment_count: 0,
  context: {} as Task["context"],
  completed_at: null,
  version: 1,
  created_by: rina.id,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  review_required: false,
  revision_requested: false,
  awaiting_approval: false,
  labels: [],
  board_column_id: null,
  archived_at: null,
  parent_task_id: null,
  subtask_progress: { done: 0, total: 0 } as Task["subtask_progress"],
};

async function render(
  path: string,
  seed: (client: QueryClient) => void,
  search: { status?: Project["status"] } = {},
): Promise<string> {
  i18n.loadAndActivate({ locale: "en", messages: {} });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed(client);
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({ getParentRoute: () => root, id: "_app", component: Outlet });
  const page = (to: string, component: ComponentType) =>
    createRoute({
      getParentRoute: () => app,
      path: to,
      validateSearch: () => ({ limit: 25, ...search }),
      component,
    });
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren([
        page("/projects/", ProjectsPage),
        page("/projects/$projectId", ProjectDetailPage),
      ]),
    ]),
    history: createMemoryHistory({
      initialEntries: [`${path}?${new URLSearchParams({ limit: "25", ...search })}`],
    }),
  });
  await router.load();
  return renderToStaticMarkup(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <SessionProvider>
          <RouterProvider router={router as never} />
        </SessionProvider>
      </QueryClientProvider>
    </I18nProvider>,
  );
}

function between(html: string, start: string, end: string): string {
  const from = html.indexOf(start);
  const to = html.indexOf(end, from);
  expect(from).toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return html.slice(from, to);
}

async function list(patch: Partial<Project>, search: { status?: Project["status"] } = {}) {
  const html = await render(
    "/projects",
    (client) =>
      client.setQueryDefaults(["/api/v1/projects"], {
        initialData: {
          fields: "full",
          items: [{ ...base, ...patch }],
          next_cursor: null,
          prev_cursor: null,
        },
      }),
    search,
  );
  return {
    head: between(html, "<thead", "</thead>"),
    row: between(html, "<tbody", "</tbody>"),
    card: between(html, "<li", "</li>"),
  };
}

async function detail(patch: Partial<ProjectDetail>, task: Partial<Task> = {}) {
  const html = await render(`/projects/${projectId}`, (client) => {
    client.setQueryData(getGetProjectQueryKey(projectId), { ...base, ...patch });
    client.setQueryDefaults(["/api/v1/tasks"], {
      initialData: { items: [{ ...baseTask, ...task }], next_cursor: null, prev_cursor: null },
    });
  });
  return {
    html,
    header: between(html, "<header", "</header>"),
    row: between(html, "<tbody", "</tbody>"),
    card: between(html.slice(html.indexOf("</table>")), "<li", "</li>"),
  };
}

const srOnly = (text: string) =>
  new RegExp(`<span class="[^"]*sr-only[^"]*">(<span[^>]*>)?${text}<`);
const percent = />\s*25\s?%\s*</;

describe("P-01 Active next to a risk", () => {
  test.each(["late", "at_risk"] as const)("hidden when the project is %s", async (risk) => {
    const label = risk === "late" ? ">Late<" : ">At risk<";
    const badge = label.slice(1);
    const { card } = await list({ risk });
    expect(card).toContain(badge);
    expect(card).not.toContain("Active<");
    const { header } = await detail({ risk });
    expect(header).toContain(badge);
    expect(header).not.toContain("Active<");
  });

  test("shown when on track, and closed statuses always show", async () => {
    expect((await list({})).card).toContain("Active<");
    expect((await detail({})).header).toContain("Active<");
    const closed = { status: "cancelled", risk: "late" } as const;
    expect((await list(closed)).card).toContain("Cancelled<");
    expect((await detail(closed)).header).toContain("Cancelled<");
  });
});

test("P-02 progress keeps the bar and the count without a visible percent", async () => {
  const { row, card } = await list({});
  const { header } = await detail({});
  for (const [html, count] of [
    [row, "2 of 8"],
    [card, "2 of 8 tasks done"],
    [header, "2 of 8 done"],
  ] as const) {
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuetext="25%"');
    expect(html).toContain(count);
    expect(html).not.toMatch(percent);
  }
});

describe("P-05 task without a due date", () => {
  test("is empty on the card and sr-only in the table", async () => {
    const { row, card } = await detail({});
    expect(row).toMatch(srOnly("None"));
    expect(card).not.toContain("No due date");
  });

  test("a due date and its overdue mark show in both", async () => {
    const { row, card } = await detail({}, { due_date: "2020-01-02" });
    for (const html of [row, card]) {
      expect(html).toContain('dateTime="2020-01-02"');
      expect(html).toContain("Overdue by");
      expect(html).not.toMatch(srOnly("None"));
    }
  });
});

describe("P-07 and P-08 closed projects in the list", () => {
  test.each(["completed", "cancelled"] as const)("%s hides progress and No PIC", async (status) => {
    const { row, card } = await list({ status });
    expect(row).not.toContain("progressbar");
    expect(row).toMatch(srOnly("2 of 8 done"));
    expect(row).toMatch(srOnly("No PIC"));
    expect(card).not.toContain("progressbar");
    expect(card).not.toContain("tasks done");
  });

  test.each(["completed", "cancelled"] as const)(
    "the Progress column is absent when the filter is %s",
    async (status) => {
      expect((await list({ status }, { status })).head).not.toContain("Progress");
    },
  );

  test("the Progress column stays for all statuses and for active", async () => {
    expect((await list({ status: "completed" })).head).toContain("Progress");
    expect((await list({}, { status: "active" })).head).toContain("Progress");
  });

  test("a closed project still shows its PIC", async () => {
    const { row, card } = await list({ status: "completed", pics: [rina] });
    expect(row).toContain("Rina");
    expect(card).toContain("Rina");
  });

  test("an active project shows progress and No PIC", async () => {
    const { row } = await list({});
    expect(row).toContain("progressbar");
    expect(row).toContain("No PIC");
    expect(row).not.toMatch(srOnly("No PIC"));
  });
});
