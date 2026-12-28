import { describe, expect, test } from "bun:test";

import type { Me } from "../src/api/generated/model/me";
import type { MePermissions } from "../src/api/generated/model/mePermissions";
import {
  activeItemsOf,
  anythingWaiting,
  badgeCountOf,
  badgeText,
  bootHintOf,
  drawerPanelOf,
  hasRailItem,
  hasWork,
  homeFor,
  inlinePanelOf,
  orgPanelOf,
  personaOf,
  railCurrentOf,
  railGroupsOf,
  railTopOf,
  shellPathOf,
  shellViewerOf,
  showsTabletPanelToggle,
  spaceOf,
  widthOf,
  workPanelActiveOf,
  type ShellViewer,
} from "../src/app/shell/shell-model";
import { workSectionKey } from "../src/app/shell/section-storage";

const homeOf = (viewer: ShellViewer) => homeFor(viewer.tenantRole ?? viewer.activeDivisionRole).to;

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

const supervisorPermissions = { ...none, review_tasks: true, view_dashboard: true };
const managerPermissions = {
  ...supervisorPermissions,
  view_all_divisions: true,
};
const adminPermissions = {
  ...managerPermissions,
  manage_organization: true,
  manage_users: true,
  view_audit: true,
  manage_tenant: true,
};

function viewer(
  partial: Pick<Me, "tenant_role" | "memberships" | "active_division_id"> &
    Partial<Pick<Me, "platform_admin" | "permissions">>,
): ShellViewer {
  const platformAdmin = partial.platform_admin ?? false;
  const permissions = partial.permissions ?? none;
  return shellViewerOf({
    ...partial,
    platform_admin: platformAdmin,
    permissions: { ...permissions, manage_platform: platformAdmin },
  });
}

const staff = viewer({
  tenant_role: null,
  memberships: [{ division_id: "a", role: "staff" }],
  active_division_id: "a",
});
const supervisor = viewer({
  tenant_role: null,
  memberships: [{ division_id: "a", role: "supervisor" }],
  active_division_id: "a",
  permissions: supervisorPermissions,
});
const manager = viewer({
  tenant_role: "manager",
  memberships: [],
  active_division_id: "a",
  permissions: managerPermissions,
});
const adminMember = viewer({
  tenant_role: "admin",
  memberships: [{ division_id: "a", role: "staff" }],
  active_division_id: "a",
  permissions: adminPermissions,
});
const admin = viewer({
  tenant_role: "admin",
  memberships: [{ division_id: "a", role: "staff" }],
  active_division_id: "b",
  permissions: adminPermissions,
});
const noDivision = viewer({ tenant_role: null, memberships: [], active_division_id: null });

const ids = (items: readonly { id: string }[]) => items.map((entry) => entry.id);

function rail(v: ShellViewer) {
  const groups = railGroupsOf(v);
  return {
    main: ids(groups.main),
    more: ids(groups.more),
    installation: ids(groups.installation),
  };
}

describe("persona", () => {
  test("maps the /me shape to the ADR 0050 rows", () => {
    expect(personaOf(staff)).toBe("staff");
    expect(personaOf(supervisor)).toBe("supervisor");
    expect(personaOf(manager)).toBe("manager");
    expect(personaOf(adminMember)).toBe("admin-member");
    expect(personaOf(admin)).toBe("admin");
    expect(personaOf(noDivision)).toBe("no-division");
  });

  test("the role follows the membership in the active division", () => {
    const user = viewer({
      tenant_role: null,
      memberships: [
        { division_id: "a", role: "supervisor" },
        { division_id: "b", role: "staff" },
      ],
      active_division_id: "b",
    });
    expect(personaOf(user)).toBe("staff");
  });

  test("Work belongs to managers and members of the active division", () => {
    expect([staff, supervisor, manager, adminMember].every(hasWork)).toBe(true);
    expect(hasWork(admin)).toBe(false);
    expect(hasWork(noDivision)).toBe(false);
  });
});

describe("rail items per role (ADR 0050)", () => {
  test("Staff", () => {
    expect(rail(staff)).toEqual({
      main: ["tasks", "my-kpis", "knowledge"],
      more: ["division"],
      installation: [],
    });
    expect(homeOf(staff)).toBe("/tasks");
  });

  test("Staff with review rights keep the Review queue", () => {
    const reviewer = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "a",
      permissions: { ...none, review_tasks: true },
    });
    expect(rail(reviewer).more).toEqual(["division", "reviews"]);
    expect(activeItemsOf(reviewer, "/reviews/r1").rail).toBe("reviews");
  });

  test("Supervisor", () => {
    expect(rail(supervisor)).toEqual({
      main: ["tasks", "reviews", "my-kpis", "division"],
      more: ["overview", "workload", "knowledge"],
      installation: [],
    });
    expect(homeOf(supervisor)).toBe("/tasks");
  });

  test("Manager", () => {
    expect(rail(manager)).toEqual({
      main: ["org-space", "reviews", "tasks", "my-kpis"],
      more: ["knowledge"],
      installation: [],
    });
    expect(homeOf(manager)).toBe("/overview");
  });

  test("Admin who is a member of the active division", () => {
    expect(rail(adminMember)).toEqual({
      main: ["org-space", "reviews", "tasks", "my-kpis"],
      more: ["knowledge"],
      installation: [],
    });
    expect(homeOf(adminMember)).toBe("/org");
  });

  test("Admin who is not a member of the active division", () => {
    expect(rail(admin)).toEqual({
      main: ["org-space", "inbox", "reviews"],
      more: ["knowledge"],
      installation: [],
    });
    expect(homeOf(admin)).toBe("/org");
  });

  test("Without a division", () => {
    expect(rail(noDivision)).toEqual({ main: ["knowledge"], more: [], installation: [] });
    expect(homeOf(noDivision)).toBe("/");
  });

  test("Projects is never a rail item for users with Work", () => {
    for (const v of [staff, supervisor, manager, adminMember]) {
      const all = Object.values(rail(v)).flat();
      expect(all).not.toContain("projects");
    }
  });

  test("the Organization item opens the first page of the space", () => {
    const orgItem = (v: ShellViewer) => railGroupsOf(v).main.find((e) => e.id === "org-space");
    expect(orgItem(manager)?.to).toBe("/overview");
    expect(orgItem(adminMember)?.to).toBe("/org");
    expect(orgItem(admin)?.to).toBe("/org");
  });

  test("Ecopa integration sits in Installation for platform admins who are not admins", () => {
    const platformStaff = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "a",
      platform_admin: true,
    });
    expect(rail(platformStaff).installation).toEqual(["platform-ecopa"]);
    const platformAdmin = viewer({
      tenant_role: "admin",
      memberships: [],
      active_division_id: "a",
      permissions: adminPermissions,
      platform_admin: true,
    });
    expect(rail(platformAdmin).installation).toEqual([]);
    expect(orgPanelOf(platformAdmin).at(-1)).toMatchObject({
      key: "installation",
      items: [{ id: "platform-ecopa" }],
    });
  });

  test("items follow the display permissions from /me", () => {
    const supervisorWithoutDashboard = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "supervisor" }],
      active_division_id: "a",
      permissions: { ...none, review_tasks: true },
    });
    expect(rail(supervisorWithoutDashboard).more).toEqual(["workload", "knowledge"]);
  });

  test("Workload stays in More for a supervisor because the API allows it per division", () => {
    const supervisorWithoutOverview = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "supervisor" }],
      active_division_id: "a",
      permissions: { ...none, review_tasks: true },
    });
    expect(rail(supervisorWithoutOverview).more).toContain("workload");
    expect(activeItemsOf(supervisorWithoutOverview, "/workload").rail).toBe("workload");
    expect(rail(staff).more).not.toContain("workload");
  });

  test("a manager or admin without any division has no Work items and no Inbox", () => {
    const lonelyManager = viewer({
      tenant_role: "manager",
      memberships: [],
      active_division_id: null,
      permissions: managerPermissions,
    });
    expect(rail(lonelyManager).main).toEqual(["org-space", "reviews"]);
    const lonelyAdmin = viewer({
      tenant_role: "admin",
      memberships: [],
      active_division_id: null,
      permissions: adminPermissions,
    });
    expect(rail(lonelyAdmin).main).toEqual(["org-space", "reviews"]);
  });

  test("the Division area uses one icon for every role", () => {
    const groups = railGroupsOf(supervisor);
    const division = [...groups.main, ...groups.more].find((entry) => entry.id === "division");
    const divisions = (v: ShellViewer) =>
      orgPanelOf(v)
        .flatMap((group) => group.items)
        .find((entry) => entry.id === "org-divisions");
    expect(division).toBeDefined();
    expect(divisions(admin)?.icon).toBe(division!.icon);
    expect(divisions(manager)?.icon).toBe(division!.icon);
  });
});

describe("Organization panel", () => {
  test("admin", () => {
    expect(orgPanelOf(admin).map((group) => ids(group.items))).toEqual([
      ["org-divisions", "org-settings", "users", "audit"],
      ["overview", "workload"],
    ]);
  });

  test("manager", () => {
    const groups = orgPanelOf(manager);
    expect(groups.map((group) => ids(group.items))).toEqual([
      ["org-divisions"],
      ["overview", "workload"],
    ]);
    expect(groups[0]?.items[0]?.to).toBe("/org");
  });

  test("no Organization space for other roles", () => {
    for (const v of [staff, supervisor, noDivision]) expect(orgPanelOf(v)).toEqual([]);
  });
});

describe("space and active item", () => {
  test("Tasks is the one active item across the Work space", () => {
    for (const path of ["/tasks", "/tasks/ABC-1", "/inbox", "/projects", "/projects/p1"]) {
      for (const v of [staff, supervisor, manager, adminMember]) {
        expect(spaceOf(v, path)).toBe("work");
        expect(activeItemsOf(v, path)).toEqual({
          rail: "tasks",
          orgPanel: null,
          workPanel: workPanelActiveOf(path),
        });
      }
    }
  });

  test("an admin outside the active division has no Work space; Inbox is its own item", () => {
    expect(spaceOf(admin, "/inbox")).toBe("other");
    expect(activeItemsOf(admin, "/inbox").rail).toBe("inbox");
  });

  test("Organization space pages", () => {
    expect(spaceOf(admin, "/users")).toBe("org");
    expect(activeItemsOf(admin, "/users")).toEqual({
      rail: "org-space",
      orgPanel: "users",
      workPanel: null,
    });
    expect(activeItemsOf(admin, "/org/settings")).toEqual({
      rail: "org-space",
      orgPanel: "org-settings",
      workPanel: null,
    });
    expect(activeItemsOf(admin, "/org/divisions/d1").orgPanel).toBe("org-divisions");
    expect(activeItemsOf(manager, "/overview")).toEqual({
      rail: "org-space",
      orgPanel: "overview",
      workPanel: null,
    });
    expect(activeItemsOf(manager, "/division")).toEqual({
      rail: "org-space",
      orgPanel: "org-divisions",
      workPanel: null,
    });
  });

  test("division pages stay in the Organization space for managers and admins", () => {
    for (const path of [
      "/division",
      "/division/members",
      "/division/kpis",
      "/objectives/o1",
      "/objectives/o1/kpis/k1",
      "/kpis/k1",
    ]) {
      for (const v of [manager, adminMember, admin]) {
        expect(spaceOf(v, path)).toBe("org");
        expect(activeItemsOf(v, path)).toEqual({
          rail: "org-space",
          orgPanel: "org-divisions",
          workPanel: null,
        });
      }
      expect(spaceOf(supervisor, path)).toBe("other");
    }
  });

  test("exactly one item is the current page in every space", () => {
    const cases: [ShellViewer, string][] = [
      [admin, "/users"],
      [admin, "/division/members"],
      [manager, "/overview"],
      [manager, "/kpis/k1"],
      [staff, "/tasks"],
      [supervisor, "/division"],
      [admin, "/inbox"],
      [staff, "/inbox"],
      [staff, "/tasks/ABC-1"],
      [manager, "/projects/p1"],
      [supervisor, "/kpis/k1"],
    ];
    for (const [v, path] of cases) {
      const active = activeItemsOf(v, path);
      const space = spaceOf(v, path);
      for (const width of ["phone", "tablet", "desktop"] as const) {
        for (const open of [true, false]) {
          const panel =
            width === "phone" ? drawerPanelOf(v, space) : inlinePanelOf(width, space, open);
          const current = railCurrentOf(active, panel, false);
          const pages =
            (active.rail && current === "page" ? 1 : 0) +
            (panel === "org" && active.orgPanel ? 1 : 0) +
            (panel === "work" && active.workPanel ? 1 : 0);
          expect(pages).toBe(1);
        }
      }
    }
  });

  test("Performance is a plain rail item for supervisors", () => {
    expect(spaceOf(supervisor, "/overview")).toBe("other");
    expect(activeItemsOf(supervisor, "/overview").rail).toBe("overview");
  });

  test("other pages pick the longest rail match or an alias", () => {
    expect(activeItemsOf(staff, "/my-kpis").rail).toBe("my-kpis");
    expect(activeItemsOf(staff, "/knowledge").rail).toBe("knowledge");
    expect(activeItemsOf(supervisor, "/division/members").rail).toBe("division");
    expect(activeItemsOf(supervisor, "/objectives/o1").rail).toBe("division");
    expect(activeItemsOf(supervisor, "/reviews/r1").rail).toBe("reviews");
    expect(activeItemsOf(staff, "/settings")).toEqual({
      rail: null,
      orgPanel: null,
      workPanel: null,
    });
  });

  test("Ecopa integration belongs to the Organization space only for admins", () => {
    const platformAdmin = viewer({
      tenant_role: "admin",
      memberships: [],
      active_division_id: "a",
      permissions: adminPermissions,
      platform_admin: true,
    });
    expect(activeItemsOf(platformAdmin, "/platform/ecopa")).toEqual({
      rail: "org-space",
      orgPanel: "platform-ecopa",
      workPanel: null,
    });
    const platformStaff = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "a",
      platform_admin: true,
    });
    expect(activeItemsOf(platformStaff, "/platform/ecopa/sync")).toEqual({
      rail: "platform-ecopa",
      orgPanel: null,
      workPanel: null,
    });
  });
});

describe("panels per width", () => {
  test("width breakpoints", () => {
    expect(widthOf(360)).toBe("phone");
    expect(widthOf(767)).toBe("phone");
    expect(widthOf(768)).toBe("tablet");
    expect(widthOf(1023)).toBe("tablet");
    expect(widthOf(1024)).toBe("desktop");
    expect(widthOf(1280)).toBe("desktop");
  });

  test("desktop shows the panel only in the Work and Organization spaces", () => {
    expect(inlinePanelOf("desktop", "work", false)).toBe("work");
    expect(inlinePanelOf("desktop", "org", false)).toBe("org");
    expect(inlinePanelOf("desktop", "other", true)).toBeNull();
  });

  test("tablet panel starts closed and follows the toggle", () => {
    expect(inlinePanelOf("tablet", "work", false)).toBeNull();
    expect(inlinePanelOf("tablet", "work", true)).toBe("work");
    expect(showsTabletPanelToggle("tablet", "work")).toBe(true);
    expect(showsTabletPanelToggle("tablet", "other")).toBe(false);
    expect(showsTabletPanelToggle("desktop", "work")).toBe(false);
    expect(showsTabletPanelToggle("phone", "work")).toBe(false);
  });

  test("phone has no inline panel; the drawer holds the panel of the current space", () => {
    expect(inlinePanelOf("phone", "work", true)).toBeNull();
    expect(drawerPanelOf(staff, "other")).toBe("work");
    expect(drawerPanelOf(manager, "org")).toBe("org");
    expect(drawerPanelOf(manager, "work")).toBe("work");
    expect(drawerPanelOf(admin, "other")).toBeNull();
    expect(drawerPanelOf(noDivision, "other")).toBeNull();
  });
});

describe("rail top", () => {
  test("division picker outside the Organization space, tile or logo inside it", () => {
    expect(railTopOf(staff, "work")).toBe("division-picker");
    expect(railTopOf(manager, "org")).toBe("division-tile");
    expect(railTopOf(adminMember, "org")).toBe("division-tile");
    expect(railTopOf(admin, "org")).toBe("logo");
    expect(railTopOf(admin, "other")).toBe("division-picker");
    expect(railTopOf(noDivision, "other")).toBe("logo");
  });
});

describe("badges", () => {
  test("reviews and inbox counts", () => {
    const counts = { pendingReviews: 3, inboxUnread: 120, actualsToFill: 0 };
    expect(badgeCountOf("reviews", counts)).toBe(3);
    expect(badgeCountOf("inbox", counts)).toBe(120);
    expect(badgeCountOf("tasks", counts)).toBe(0);
    expect(badgeText(0)).toBeNull();
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
  });
});

describe("Work panel active row", () => {
  test("Inbox, the Tasks list and Projects own their row; record pages under Tasks do not", () => {
    expect(workPanelActiveOf("/inbox")).toBe("inbox");
    expect(workPanelActiveOf("/tasks")).toBe("tasks");
    expect(workPanelActiveOf("/tasks/ABC-1")).toBeNull();
    expect(workPanelActiveOf("/projects")).toBe("projects");
    expect(workPanelActiveOf("/projects/p1")).toBe("projects");
    expect(workPanelActiveOf("/my-kpis")).toBeNull();
  });

  test("the rail Tasks item is the current page only when no panel row is", () => {
    const onTasks = activeItemsOf(staff, "/tasks");
    expect(railCurrentOf(onTasks, "work", false)).toBe("true");
    expect(railCurrentOf(onTasks, null, false)).toBe("page");
    const onTask = activeItemsOf(staff, "/tasks/ABC-1");
    expect(railCurrentOf(onTask, "work", false)).toBe("page");
    expect(railCurrentOf(onTask, "work", true)).toBe("true");
    expect(railCurrentOf(onTask, null, true)).toBe("page");
  });
});

describe("KPI pages follow the space they were opened from", () => {
  test("the origin area replaces the path only for /kpis/*", () => {
    expect(shellPathOf("/kpis/k1", "/my-kpis")).toBe("/my-kpis");
    expect(shellPathOf("/kpis/k1", null)).toBe("/kpis/k1");
    expect(shellPathOf("/objectives/o1", "/my-kpis")).toBe("/objectives/o1");
  });

  test("opened from KPI saya, Tasks or Performance", () => {
    expect(activeItemsOf(manager, "/kpis/k1", "/my-kpis")).toEqual({
      rail: "my-kpis",
      orgPanel: null,
      workPanel: null,
    });
    expect(activeItemsOf(staff, "/kpis/k1", "/tasks")).toEqual({
      rail: "tasks",
      orgPanel: null,
      workPanel: null,
    });
    expect(activeItemsOf(manager, "/kpis/k1", "/overview")).toEqual({
      rail: "org-space",
      orgPanel: "overview",
      workPanel: null,
    });
    expect(activeItemsOf(adminMember, "/kpis/k1", "/division")).toEqual({
      rail: "org-space",
      orgPanel: "org-divisions",
      workPanel: null,
    });
  });
});

describe("a person's final score", () => {
  test("belongs to Performance, or to My KPIs when opened from there", () => {
    expect(activeItemsOf(manager, "/scores/u1", "/overview")).toEqual({
      rail: "org-space",
      orgPanel: "overview",
      workPanel: null,
    });
    expect(activeItemsOf(manager, "/scores/u1", "/my-kpis").rail).toBe("my-kpis");
    expect(activeItemsOf(staff, "/scores/u1", "/my-kpis").rail).toBe("my-kpis");
  });
});

describe("lists opened from another area keep that area active", () => {
  test("a filtered list from Performance keeps Performance highlighted", () => {
    for (const list of ["/division", "/division/kpis", "/projects"]) {
      expect(activeItemsOf(manager, list, "/overview", "/overview")).toEqual({
        rail: "org-space",
        orgPanel: "overview",
        workPanel: null,
      });
      expect(spaceOf(manager, shellPathOf(list, "/overview", "/overview"))).toBe("org");
    }
  });

  test("without a link origin the list owns its area", () => {
    expect(activeItemsOf(manager, "/division", "/division").orgPanel).toBe("org-divisions");
    expect(activeItemsOf(manager, "/division", "/overview", null).orgPanel).toBe("org-divisions");
    expect(shellPathOf("/division/import", "/overview", "/overview")).toBe("/division/import");
    expect(shellPathOf("/tasks/t1", "/overview", "/overview")).toBe("/tasks/t1");
  });

  test("Knowledge opened from Tasks keeps Tasks active", () => {
    expect(activeItemsOf(staff, "/knowledge", "/tasks", "/tasks").rail).toBe("tasks");
  });
});

describe("Work section collapse key", () => {
  test("is per user and per division", () => {
    const key = workSectionKey({ userId: "u1", divisionId: "d1" }, "tasks");
    expect(key).not.toBe(workSectionKey({ userId: "u2", divisionId: "d1" }, "tasks"));
    expect(key).not.toBe(workSectionKey({ userId: "u1", divisionId: "d2" }, "tasks"));
    expect(key).not.toBe(workSectionKey({ userId: "u1", divisionId: "d1" }, "projects"));
  });
});

describe("bootHintOf", () => {
  test("records boot role, org space and Work for the first-paint skeleton", () => {
    expect(bootHintOf(admin)).toBe("admin:10");
    expect(bootHintOf(adminMember)).toBe("admin:11");
    expect(bootHintOf(manager)).toBe("manager:11");
    expect(bootHintOf(supervisor)).toBe("staff:01");
    expect(
      bootHintOf(
        viewer({
          tenant_role: null,
          memberships: [{ division_id: "a", role: "supervisor" }],
          active_division_id: "a",
          permissions: { ...supervisorPermissions, manage_objectives: true },
        }),
      ),
    ).toBe("manager:01");
    expect(bootHintOf(staff)).toBe("staff:01");
    expect(bootHintOf(noDivision)).toBe("staff:00");
  });
});

describe("landing (ADR 0069)", () => {
  const supervisorElsewhere = viewer({
    tenant_role: null,
    memberships: [{ division_id: "a", role: "supervisor" }],
    active_division_id: "b",
  });

  test("a supervisor who is not a member of the active division lands on the start page", () => {
    expect(homeOf(supervisorElsewhere)).toBe("/");
  });

  test("a supervisor who is only staff in the active division lands on Tasks", () => {
    const user = viewer({
      tenant_role: null,
      memberships: [
        { division_id: "a", role: "supervisor" },
        { division_id: "b", role: "staff" },
      ],
      active_division_id: "b",
    });
    expect(homeOf(user)).toBe("/tasks");
  });

  test("whoever lands on Tasks has the Tasks item", () => {
    for (const v of [staff, supervisor, manager, adminMember, admin, noDivision]) {
      if (homeOf(v) === "/tasks") expect(hasRailItem(v, "tasks")).toBe(true);
    }
  });
});

describe("what is waiting (ADR 0069)", () => {
  const nothing = { pendingReviews: 0, inboxUnread: 0, actualsToFill: 0 };

  test("My KPIs carries the number of actuals to fill in", () => {
    expect(badgeCountOf("my-kpis", { ...nothing, actualsToFill: 4 })).toBe(4);
    expect(badgeCountOf("tasks", { ...nothing, actualsToFill: 4 })).toBe(0);
  });

  test("the number belongs to everyone with the My KPIs item, managers included", () => {
    for (const v of [staff, supervisor, manager, adminMember]) {
      expect(hasRailItem(v, "my-kpis")).toBe(true);
    }
    for (const v of [admin, noDivision]) expect(hasRailItem(v, "my-kpis")).toBe(false);
  });

  test("any one source is enough, and nothing left means no dot", () => {
    expect(anythingWaiting(nothing)).toBe(false);
    expect(anythingWaiting({ ...nothing, pendingReviews: 1 })).toBe(true);
    expect(anythingWaiting({ ...nothing, inboxUnread: 1 })).toBe(true);
    expect(anythingWaiting({ ...nothing, actualsToFill: 1 })).toBe(true);
  });
});
