import { describe, expect, test } from "bun:test";

import type { Me } from "../src/api/generated/model/me";
import type { MePermissions } from "../src/api/generated/model/mePermissions";
import {
  activeItemsOf,
  anythingWaiting,
  badgeCountOf,
  badgeText,
  bootHintOf,
  hasInbox,
  hasMenuItem,
  hasWork,
  homeFor,
  personaOf,
  menuGroupsOf,
  menuItemStaysAfterSwitch,
  orgMenuOf,
  shellPathOf,
  shellViewerOf,
  spaceOf,
  workActiveOf,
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

function menu(v: ShellViewer) {
  const groups = menuGroupsOf(v);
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

describe("menu items per role (ADR 0050)", () => {
  test("Staff", () => {
    expect(menu(staff)).toEqual({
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
    expect(menu(reviewer).more).toEqual(["division", "reviews"]);
    expect(activeItemsOf(reviewer, "/reviews/r1").item).toBe("reviews");
  });

  test("Supervisor", () => {
    expect(menu(supervisor)).toEqual({
      main: ["tasks", "reviews", "my-kpis", "division"],
      more: ["overview", "workload", "knowledge"],
      installation: [],
    });
    expect(homeOf(supervisor)).toBe("/tasks");
  });

  test("Manager", () => {
    expect(menu(manager)).toEqual({
      main: ["org-space", "reviews", "tasks", "my-kpis"],
      more: ["knowledge"],
      installation: [],
    });
    expect(homeOf(manager)).toBe("/overview");
  });

  test("Admin who is a member of the active division", () => {
    expect(menu(adminMember)).toEqual({
      main: ["org-space", "reviews", "tasks", "my-kpis"],
      more: ["knowledge"],
      installation: [],
    });
    expect(homeOf(adminMember)).toBe("/org");
  });

  test("Admin who is not a member of the active division", () => {
    expect(menu(admin)).toEqual({
      main: ["org-space", "reviews"],
      more: ["knowledge"],
      installation: [],
    });
    expect(homeOf(admin)).toBe("/org");
  });

  test("Without a division", () => {
    expect(menu(noDivision)).toEqual({ main: ["knowledge"], more: [], installation: [] });
    expect(homeOf(noDivision)).toBe("/");
  });

  test("Projects is never a menu item for users with Work", () => {
    for (const v of [staff, supervisor, manager, adminMember]) {
      const all = Object.values(menu(v)).flat();
      expect(all).not.toContain("projects");
    }
  });

  test("the Organization item opens the first page of the space", () => {
    const orgItem = (v: ShellViewer) => menuGroupsOf(v).main.find((e) => e.id === "org-space");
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
    expect(menu(platformStaff).installation).toEqual(["platform-ecopa"]);
    const platformAdmin = viewer({
      tenant_role: "admin",
      memberships: [],
      active_division_id: "a",
      permissions: adminPermissions,
      platform_admin: true,
    });
    expect(menu(platformAdmin).installation).toEqual([]);
    expect(orgMenuOf(platformAdmin).at(-1)).toMatchObject({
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
    expect(menu(supervisorWithoutDashboard).more).toEqual(["workload", "knowledge"]);
  });

  test("Workload stays in More for a supervisor because the API allows it per division", () => {
    const supervisorWithoutOverview = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "supervisor" }],
      active_division_id: "a",
      permissions: { ...none, review_tasks: true },
    });
    expect(menu(supervisorWithoutOverview).more).toContain("workload");
    expect(activeItemsOf(supervisorWithoutOverview, "/workload").item).toBe("workload");
    expect(menu(staff).more).not.toContain("workload");
  });

  test("a manager or admin without any division has no Work items", () => {
    const lonelyManager = viewer({
      tenant_role: "manager",
      memberships: [],
      active_division_id: null,
      permissions: managerPermissions,
    });
    expect(menu(lonelyManager).main).toEqual(["org-space", "reviews"]);
    const lonelyAdmin = viewer({
      tenant_role: "admin",
      memberships: [],
      active_division_id: null,
      permissions: adminPermissions,
    });
    expect(menu(lonelyAdmin).main).toEqual(["org-space", "reviews"]);
  });

  test("the Division area uses one icon for every role", () => {
    const groups = menuGroupsOf(supervisor);
    const division = [...groups.main, ...groups.more].find((entry) => entry.id === "division");
    const divisions = (v: ShellViewer) =>
      orgMenuOf(v)
        .flatMap((group) => group.items)
        .find((entry) => entry.id === "org-divisions");
    expect(division).toBeDefined();
    expect(divisions(admin)?.icon).toBe(division!.icon);
    expect(divisions(manager)?.icon).toBe(division!.icon);
  });
});

describe("Organization submenu", () => {
  test("admin", () => {
    expect(orgMenuOf(admin).map((group) => ids(group.items))).toEqual([
      ["org-divisions", "org-settings", "users", "audit"],
      ["overview", "workload"],
    ]);
  });

  test("manager", () => {
    const groups = orgMenuOf(manager);
    expect(groups.map((group) => ids(group.items))).toEqual([
      ["org-divisions"],
      ["overview", "workload"],
    ]);
    expect(groups[0]?.items[0]?.to).toBe("/org");
  });

  test("no Organization space for other roles", () => {
    for (const v of [staff, supervisor, noDivision]) expect(orgMenuOf(v)).toEqual([]);
  });
});

describe("space and active item", () => {
  test("Tasks is active on its list and records; Projects has its own group", () => {
    for (const v of [staff, supervisor, manager, adminMember]) {
      for (const path of ["/tasks", "/tasks/ABC-1", "/projects", "/projects/p1"]) {
        expect(spaceOf(v, path)).toBe("work");
        expect(activeItemsOf(v, path)).toEqual({
          item: path.startsWith("/tasks") ? "tasks" : null,
          org: null,
          work: workActiveOf(path),
        });
      }
    }
  });

  test("the inbox page belongs to the bell, not to a menu item", () => {
    for (const v of [staff, manager, admin]) {
      expect(spaceOf(v, "/inbox")).toBe("other");
      expect(activeItemsOf(v, "/inbox")).toEqual({ item: null, org: null, work: null });
    }
  });

  test("everyone with an active division has the bell", () => {
    expect([staff, supervisor, manager, adminMember, admin].every(hasInbox)).toBe(true);
    expect(hasInbox(noDivision)).toBe(false);
  });

  test("Organization space pages", () => {
    expect(spaceOf(admin, "/users")).toBe("org");
    expect(activeItemsOf(admin, "/users")).toEqual({
      item: "org-space",
      org: "users",
      work: null,
    });
    expect(activeItemsOf(admin, "/org/settings")).toEqual({
      item: "org-space",
      org: "org-settings",
      work: null,
    });
    expect(activeItemsOf(admin, "/org/divisions/d1").org).toBe("org-divisions");
    expect(activeItemsOf(manager, "/overview")).toEqual({
      item: "org-space",
      org: "overview",
      work: null,
    });
    expect(activeItemsOf(manager, "/division")).toEqual({
      item: "org-space",
      org: "org-divisions",
      work: null,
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
          item: "org-space",
          org: "org-divisions",
          work: null,
        });
      }
      expect(spaceOf(supervisor, path)).toBe("other");
    }
  });

  test("Performance is a plain menu item for supervisors", () => {
    expect(spaceOf(supervisor, "/overview")).toBe("other");
    expect(activeItemsOf(supervisor, "/overview").item).toBe("overview");
  });

  test("other pages pick the longest menu match or an alias", () => {
    expect(activeItemsOf(staff, "/my-kpis").item).toBe("my-kpis");
    expect(activeItemsOf(staff, "/knowledge").item).toBe("knowledge");
    expect(activeItemsOf(supervisor, "/division/members").item).toBe("division");
    expect(activeItemsOf(supervisor, "/objectives/o1").item).toBe("division");
    expect(activeItemsOf(supervisor, "/reviews/r1").item).toBe("reviews");
    expect(activeItemsOf(staff, "/settings")).toEqual({
      item: null,
      org: null,
      work: null,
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
      item: "org-space",
      org: "platform-ecopa",
      work: null,
    });
    const platformStaff = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "a",
      platform_admin: true,
    });
    expect(activeItemsOf(platformStaff, "/platform/ecopa/sync")).toEqual({
      item: "platform-ecopa",
      org: null,
      work: null,
    });
  });
});

describe("badges", () => {
  test("reviews and inbox counts", () => {
    const counts = { pendingReviews: 3, inboxUnread: 120, actualsToFill: 0 };
    expect(badgeCountOf("reviews", counts)).toBe(3);
    expect(badgeCountOf("tasks", counts)).toBe(0);
    expect(badgeText(0)).toBeNull();
    expect(badgeText(99)).toBe("99");
    expect(badgeText(100)).toBe("99+");
  });
});

describe("active Work row", () => {
  test("the Tasks list and Projects own their row; record pages under Tasks do not", () => {
    expect(workActiveOf("/tasks")).toBe("tasks");
    expect(workActiveOf("/tasks/ABC-1")).toBeNull();
    expect(workActiveOf("/projects")).toBe("projects");
    expect(workActiveOf("/projects/p1")).toBe("projects");
    expect(workActiveOf("/my-kpis")).toBeNull();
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
      item: "my-kpis",
      org: null,
      work: null,
    });
    expect(activeItemsOf(staff, "/kpis/k1", "/tasks")).toEqual({
      item: "tasks",
      org: null,
      work: null,
    });
    expect(activeItemsOf(manager, "/kpis/k1", "/overview")).toEqual({
      item: "org-space",
      org: "overview",
      work: null,
    });
    expect(activeItemsOf(adminMember, "/kpis/k1", "/division")).toEqual({
      item: "org-space",
      org: "org-divisions",
      work: null,
    });
  });
});

describe("a person's final score", () => {
  test("belongs to Performance, or to My KPIs when opened from there", () => {
    expect(activeItemsOf(manager, "/scores/u1", "/overview")).toEqual({
      item: "org-space",
      org: "overview",
      work: null,
    });
    expect(activeItemsOf(manager, "/scores/u1", "/my-kpis").item).toBe("my-kpis");
    expect(activeItemsOf(staff, "/scores/u1", "/my-kpis").item).toBe("my-kpis");
  });
});

describe("lists opened from another area keep that area active", () => {
  test("a filtered list from Performance keeps Performance highlighted", () => {
    for (const list of ["/division", "/division/kpis", "/projects"]) {
      expect(activeItemsOf(manager, list, "/overview", "/overview")).toEqual({
        item: "org-space",
        org: "overview",
        work: null,
      });
      expect(spaceOf(manager, shellPathOf(list, "/overview", "/overview"))).toBe("org");
    }
  });

  test("without a link origin the list owns its area", () => {
    expect(activeItemsOf(manager, "/division", "/division").org).toBe("org-divisions");
    expect(activeItemsOf(manager, "/division", "/overview", null).org).toBe("org-divisions");
    expect(shellPathOf("/division/import", "/overview", "/overview")).toBe("/division/import");
    expect(shellPathOf("/tasks/t1", "/overview", "/overview")).toBe("/tasks/t1");
  });

  test("a task opened from the review queue keeps Reviews active", () => {
    expect(shellPathOf("/tasks/t1", null, "/reviews")).toBe("/reviews");
    expect(shellPathOf("/tasks/t1", "/reviews", null)).toBe("/tasks/t1");
    expect(activeItemsOf(supervisor, "/tasks/t1", null, "/reviews").item).toBe("reviews");
  });

  test("Knowledge opened from Tasks keeps Tasks active", () => {
    expect(activeItemsOf(staff, "/knowledge", "/tasks", "/tasks").item).toBe("tasks");
  });
});

describe("switching the active division", () => {
  const asStaff = { activeDivisionId: "d2", activeDivisionRole: "staff" } as const;

  test("leaves a page whose menu item the new division does not have", () => {
    expect(hasMenuItem(supervisor, "workload")).toBe(true);
    expect(menuItemStaysAfterSwitch(supervisor, "workload", asStaff)).toBe(false);
  });

  test("stays on shared pages and pages outside the menu", () => {
    expect(menuItemStaysAfterSwitch(supervisor, "tasks", asStaff)).toBe(true);
    expect(menuItemStaysAfterSwitch(supervisor, null, asStaff)).toBe(true);
    expect(menuItemStaysAfterSwitch(staff, "reviews", asStaff)).toBe(true);
  });
});

describe("Work section collapse key", () => {
  test("is per user and per division", () => {
    const key = workSectionKey({ userId: "u1", divisionId: "d1" }, "projects");
    expect(key).not.toBe(workSectionKey({ userId: "u2", divisionId: "d1" }, "projects"));
    expect(key).not.toBe(workSectionKey({ userId: "u1", divisionId: "d2" }, "projects"));
    expect(key).not.toBe(workSectionKey({ userId: "u1", divisionId: "d1" }, "pinned"));
  });
});

describe("bootHintOf", () => {
  test("records menu, Organization and Tasks rows for the first-paint skeleton", () => {
    expect(bootHintOf(admin)).toBe("3:6:0");
    expect(bootHintOf(adminMember)).toBe("5:6:3");
    expect(bootHintOf(manager)).toBe("5:3:3");
    expect(bootHintOf(supervisor)).toBe("7:0:3");
    expect(bootHintOf(staff)).toBe("4:0:3");
    expect(bootHintOf(noDivision)).toBe("1:0:0");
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
      if (homeOf(v) === "/tasks") expect(hasMenuItem(v, "tasks")).toBe(true);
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
      expect(hasMenuItem(v, "my-kpis")).toBe(true);
    }
    for (const v of [admin, noDivision]) expect(hasMenuItem(v, "my-kpis")).toBe(false);
  });

  test("any one source is enough, and nothing left means no dot", () => {
    expect(anythingWaiting(nothing)).toBe(false);
    expect(anythingWaiting({ ...nothing, pendingReviews: 1 })).toBe(true);
    expect(anythingWaiting({ ...nothing, inboxUnread: 1 })).toBe(true);
    expect(anythingWaiting({ ...nothing, actualsToFill: 1 })).toBe(true);
  });
});
