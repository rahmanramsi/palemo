import { beforeEach, describe, expect, test } from "bun:test";

import type { Me } from "@/api/generated/model/me";
import type { MePermissions } from "@/api/generated/model/mePermissions";
import {
  canOpenRecentPage,
  distinctRecentLabels,
  parseRecentPages,
  RECENT_PAGES_SHOWN,
  RECENT_PAGES_STORED,
  recentPageIdentity,
  recentPageOf,
  recentPageOfVisit,
  recordOfRecentPage,
  shownRecentPages,
  withRecentPage,
  type RecentPage,
} from "@/app/shell/recent-pages/model";
import {
  clearRecentPages,
  clearRecentPagesOfOthers,
  forgetRecentPages,
  recentPagesKey,
  rememberRecentPage,
} from "@/app/shell/recent-pages/store";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const division = id(100);
const other = id(101);

function visit(route: string, params: object = {}, at = 1, search?: unknown): RecentPage {
  const page = recentPageOf(route, params, search, at);
  if (!page) throw new Error(`${route} is not a recent page`);
  return page;
}
const projectPage = (n: number, at = n) =>
  visit("/_app/projects/$projectId", { projectId: id(n) }, at);

describe("a KPI opened in My KPIs", () => {
  const routeId = "/_app/my-kpis";

  test("is remembered as that KPI when the person chose it", () => {
    expect(recentPageOfVisit({ routeId, search: { kpi: id(1) } }, 5)).toEqual({
      route: "/_app/kpis/$kpiId",
      params: { kpiId: id(1) },
      at: 5,
    });
  });

  test("is not remembered when the page selected it or the id is not valid", () => {
    const page = recentPageOf(routeId, {}, undefined, 5);
    expect(recentPageOfVisit({ routeId, search: { kpi: id(1) }, autoSelected: true }, 5)).toEqual(
      page,
    );
    expect(recentPageOfVisit({ routeId, search: { kpi: "x" } }, 5)).toEqual(page);
    expect(recentPageOfVisit({ routeId, search: {} }, 5)).toEqual(page);
  });
});

describe("what is stored", () => {
  test("route, ids and time only", () => {
    const page = recentPageOf(
      "/_app/projects/$projectId",
      { projectId: id(1), title: "Secret" },
      division,
      5,
    );
    expect(page).toEqual({
      route: "/_app/projects/$projectId",
      params: { projectId: id(1) },
      at: 5,
    });
  });

  test("division is kept only where it names the page", () => {
    expect(recentPageOf("/_app/overview/", {}, division, 1)?.division).toBe(division);
    expect(recentPageOf("/_app/overview/", {}, "free text", 1)?.division).toBeUndefined();
    expect(recentPageOf("/_app/overview/overdue-tasks", {}, division, 1)?.division).toBe(division);
    expect(recentPageOf("/_app/audit", {}, division, 1)?.division).toBeUndefined();
  });

  test("a path value that is no id is refused; a task number is an id", () => {
    expect(recentPageOf("/_app/projects/$projectId", { projectId: "budget" }, null, 1)).toBeNull();
    expect(recentPageOf("/_app/projects/$projectId", { projectId: "AB-1" }, null, 1)).toBeNull();
    expect(recentPageOf("/_app/tasks/$taskId", { taskId: "AB-1" }, null, 1)).not.toBeNull();
    expect(recentPageOf("/_app/tasks/$taskId", { taskId: "x y" }, null, 1)).toBeNull();
  });

  test("account settings, inbox and unknown routes are not recent pages", () => {
    for (const route of ["/_app/settings", "/_app/inbox", "/_app/", "/login", undefined]) {
      expect(recentPageOf(route, {}, null, 1)).toBeNull();
    }
  });

  test("broken storage gives no pages and stored extras are dropped", () => {
    for (const raw of [null, "{", "{}", '[1,{"route":"/x","at":1}]']) {
      expect(parseRecentPages(raw)).toEqual([]);
    }
    const raw = JSON.stringify([{ route: "/_app/users", params: {}, at: 1, title: "Secret" }]);
    expect(parseRecentPages(raw)).toEqual([{ route: "/_app/users", params: {}, at: 1 }]);
  });
});

describe("list", () => {
  test("a page visited again moves to the top once", () => {
    let pages: RecentPage[] = [];
    for (const page of [projectPage(1, 1), projectPage(2, 2), projectPage(1, 3)]) {
      pages = withRecentPage(pages, page, division);
    }
    expect(pages.map((page) => page.at)).toEqual([3, 2]);
  });

  test("holds six pages plus the current one", () => {
    let pages: RecentPage[] = [];
    for (let n = 1; n <= 12; n++) pages = withRecentPage(pages, projectPage(n), division);
    expect(pages).toHaveLength(RECENT_PAGES_STORED);
    const current = recentPageIdentity(projectPage(12), division);
    const shown = shownRecentPages(pages, current, division, () => true);
    expect(shown).toHaveLength(RECENT_PAGES_SHOWN);
    expect(shown.map((page) => page.at)).toEqual([11, 10, 9, 8, 7, 6]);
    expect(shownRecentPages(pages, null, division, () => true)).toHaveLength(RECENT_PAGES_SHOWN);
  });

  test("pages of one division count as one page", () => {
    const own = recentPageIdentity(visit("/_app/division/"), division);
    expect(recentPageIdentity(visit("/_app/division/kpis"), division)).toBe(own);
    const org = (divisionId: string) =>
      recentPageIdentity(visit("/_app/org/divisions/$divisionId/", { divisionId }), division);
    expect(org(division)).toBe(own);
    expect(org(other)).not.toBe(own);
  });

  test("the record that names a page", () => {
    expect(recordOfRecentPage(visit("/_app/division/kpis"), division)).toEqual({
      kind: "division",
      id: division,
    });
    expect(recordOfRecentPage(visit("/_app/overview/", {}, 1, other), division)).toEqual({
      kind: "division",
      id: other,
    });
    expect(recordOfRecentPage(visit("/_app/overview/"), division)).toBeNull();
    expect(
      recordOfRecentPage(
        visit("/_app/objectives/$objectiveId/kpis/$kpiId/edit", {
          objectiveId: id(1),
          kpiId: id(2),
        }),
        division,
      ),
    ).toEqual({ kind: "kpi", id: id(2) });
  });
});

describe("pages the viewer may open", () => {
  const none: MePermissions = {
    manage_organization: false,
    manage_users: false,
    manage_objectives: false,
    create_projects: false,
    review_tasks: false,
    view_all_divisions: false,
    view_audit: false,
    manage_tenant: false,
    create_tasks: false,
    create_knowledge: false,
    view_dashboard: false,
    manage_platform: false,
  };
  const viewer = (
    tenant_role: Me["tenant_role"],
    role: "staff" | "supervisor" | null,
    permissions: Partial<MePermissions>,
  ) =>
    ({
      tenant_role,
      active_division_id: role ? division : null,
      memberships: role ? [{ division_id: division, role }] : [],
      permissions: { ...none, ...permissions },
    }) as unknown as Me;
  const staff = viewer(null, "staff", { create_projects: true });
  const supervisor = viewer(null, "supervisor", {
    create_projects: true,
    review_tasks: true,
    view_dashboard: true,
  });
  const admin = viewer("admin", null, {
    review_tasks: true,
    view_dashboard: true,
    view_all_divisions: true,
    manage_organization: true,
    manage_tenant: true,
    manage_users: true,
    view_audit: true,
  });
  const routes = [
    "/_app/tasks/",
    "/_app/my-kpis",
    "/_app/workload",
    "/_app/overview/",
    "/_app/overview/overdue-tasks",
    "/_app/division/",
    "/_app/projects/",
    "/_app/projects/new",
    "/_app/reviews/",
    "/_app/org/",
    "/_app/org/settings",
    "/_app/users",
    "/_app/audit",
    "/_app/platform/ecopa/",
    "/_app/platform/ecopa/sync",
  ];
  const refused = (me: Me) => routes.filter((route) => !canOpenRecentPage({ route }, me));

  test("staff", () => {
    expect(refused(staff)).toEqual([
      "/_app/workload",
      "/_app/overview/",
      "/_app/overview/overdue-tasks",
      "/_app/reviews/",
      "/_app/org/",
      "/_app/org/settings",
      "/_app/users",
      "/_app/audit",
      "/_app/platform/ecopa/",
      "/_app/platform/ecopa/sync",
    ]);
  });

  test("supervisor", () => {
    expect(refused(supervisor)).toEqual([
      "/_app/org/",
      "/_app/org/settings",
      "/_app/users",
      "/_app/audit",
      "/_app/platform/ecopa/",
      "/_app/platform/ecopa/sync",
    ]);
  });

  test("admin without a division", () => {
    expect(refused(admin)).toEqual([
      "/_app/tasks/",
      "/_app/my-kpis",
      "/_app/projects/new",
      "/_app/platform/ecopa/",
      "/_app/platform/ecopa/sync",
    ]);
  });

  test("refused pages take none of the six places", () => {
    const pages = [visit("/_app/audit", {}, 9), visit("/_app/users", {}, 8)];
    for (let n = 6; n >= 1; n--) pages.push(projectPage(n));
    const shown = shownRecentPages(pages, null, division, (page) => canOpenRecentPage(page, staff));
    expect(shown.map((page) => page.at)).toEqual([6, 5, 4, 3, 2, 1]);
  });
});

describe("labels", () => {
  const name = (route: string, routeTitle: string, label: string, isRecordName = true) => ({
    route,
    routeTitle,
    label,
    isRecordName,
  });

  test("equal names get their page type, equal pages of one type a number", () => {
    expect(
      distinctRecentLabels([
        name("task", "Task", "Launch"),
        name("project", "Project", "Launch"),
        name("task", "Task", "Report"),
        name("task", "Task", "Report"),
      ]),
    ).toEqual(["Task · Launch", "Project · Launch", "Report", "Report 2"]);
  });

  test("generic titles shown while loading are not numbered", () => {
    expect(
      distinctRecentLabels([
        name("task", "Task", "Task", false),
        name("task", "Task", "Task", false),
      ]),
    ).toEqual(["Task", "Task"]);
  });
});

describe("storage", () => {
  const values = new Map<string, string>();
  const storage = new Proxy(
    {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
    {
      ownKeys: () => [...values.keys()],
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    },
  );
  const mine = { tenantId: "t1", userId: "u1", divisionId: division };
  const pagesOf = (scope: typeof mine | { tenantId: string; userId: string; divisionId: null }) =>
    parseRecentPages(values.get(recentPagesKey(scope)) ?? null);

  beforeEach(() => {
    values.clear();
    (globalThis as { window?: unknown }).window = { localStorage: storage };
  });

  test("one list per tenant, user and division", () => {
    rememberRecentPage(mine, projectPage(1));
    expect(pagesOf(mine)).toHaveLength(1);
    for (const scope of [
      { ...mine, tenantId: "t2" },
      { ...mine, userId: "u2" },
      { ...mine, divisionId: other },
      { ...mine, divisionId: null },
    ]) {
      expect(pagesOf(scope as typeof mine)).toEqual([]);
    }
  });

  test("a page whose record is gone is removed", () => {
    rememberRecentPage(mine, projectPage(1));
    rememberRecentPage(mine, projectPage(2));
    forgetRecentPages(mine, [recentPageIdentity(projectPage(1), division)]);
    expect(pagesOf(mine)).toEqual([projectPage(2)]);
  });

  test("sign-out removes every list and nothing else", () => {
    values.set("palemo-theme-mode", "dark");
    rememberRecentPage(mine, projectPage(1));
    rememberRecentPage({ ...mine, userId: "u2" }, projectPage(1));
    clearRecentPages();
    expect([...values.keys()]).toEqual(["palemo-theme-mode"]);
  });

  test("another account on the same browser loses its lists", () => {
    rememberRecentPage(mine, projectPage(1));
    rememberRecentPage({ ...mine, userId: "u2" }, projectPage(1));
    clearRecentPagesOfOthers(mine);
    expect([...values.keys()]).toEqual([recentPagesKey(mine)]);
  });
});
