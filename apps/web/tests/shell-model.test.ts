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
  appHomeOf,
  appSpacesOf,
  chosenGoalsTab,
  goalsTabOf,
  homeOf as homeLinkOf,
  itemsIn,
  spaceHomeOf,
  spaceWaits,
  personaOf,
  listAfterSwitch,
  menuItemStaysAfterSwitch,
  shellPathOf,
  shellViewerOf,
  spaceOf,
  workActiveOf,
  type ShellViewer,
} from "../src/app/shell/shell-model";
import { workSectionKey } from "../src/app/shell/section-storage";

const homeOf = (viewer: ShellViewer) => homeLinkOf(viewer).to;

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
  return {
    work: ids(itemsIn(v, "work")),
    strategy: ids(itemsIn(v, "strategy")),
    knowledge: ids(itemsIn(v, "knowledge")),
    console: ids(itemsIn(v, "console")),
  };
}

const platformStaff = viewer({
  tenant_role: null,
  memberships: [{ division_id: "a", role: "staff" }],
  active_division_id: "a",
  platform_admin: true,
});
const platformAdmin = viewer({
  tenant_role: "admin",
  memberships: [],
  active_division_id: "a",
  permissions: adminPermissions,
  platform_admin: true,
});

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

describe("menu items per role and space", () => {
  const leads = ["goals", "overview", "workload", "members"];
  const consoleItems = ["users", "admin-divisions", "audit", "org-settings"];

  test("Staff", () => {
    expect(menu(staff)).toEqual({
      work: ["tasks"],
      strategy: ["goals", "members"],
      knowledge: ["knowledge"],
      console: [],
    });
    expect(homeOf(staff)).toBe("/tasks");
  });

  test("Supervisor and manager", () => {
    for (const v of [supervisor, manager]) {
      expect(menu(v)).toEqual({
        work: ["tasks", "reviews"],
        strategy: leads,
        knowledge: ["knowledge"],
        console: [],
      });
    }
    expect(homeOf(supervisor)).toBe("/tasks");
    expect(homeOf(manager)).toBe("/overview");
  });

  test("Admins get the console; without a division it is their first page", () => {
    expect(menu(adminMember)).toEqual({
      work: ["tasks", "reviews"],
      strategy: leads,
      knowledge: ["knowledge"],
      console: consoleItems,
    });
    expect(menu(admin).work).toEqual(["reviews", "projects"]);
    expect(activeItemsOf(admin, "/projects/p1").item).toBe("projects");
    expect(homeOf(adminMember)).toBe("/overview");
    expect(homeOf(admin)).toBe("/admin/users");
    expect(appHomeOf(admin).to).toBe("/overview");
  });

  test("Without a division only Knowledge remains", () => {
    expect(appSpacesOf(noDivision)).toEqual(["knowledge"]);
    expect(homeOf(noDivision)).toBe("/");
  });

  test("Ecopa is reachable for every platform admin", () => {
    expect(menu(platformStaff).console).toEqual(["platform-ecopa"]);
    expect(spaceHomeOf(platformStaff, "console")?.to).toBe("/admin/ecopa");
    expect(menu(platformAdmin).console).toEqual([...consoleItems, "platform-ecopa"]);
  });

  test("items follow the display permissions, Workload stays for a supervisor", () => {
    const limited = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "supervisor" }],
      active_division_id: "a",
      permissions: { ...none, review_tasks: true },
    });
    expect(menu(limited).strategy).toEqual(["goals", "workload", "members"]);
  });

  test("staff with review rights keep the Review queue", () => {
    const reviewer = viewer({
      tenant_role: null,
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "a",
      permissions: { ...none, review_tasks: true },
    });
    expect(menu(reviewer).work).toEqual(["tasks", "reviews"]);
  });
});

describe("space and active item", () => {
  test("Work pages", () => {
    expect(activeItemsOf(staff, "/tasks/ABC-1")).toEqual({
      space: "work",
      item: "tasks",
      work: null,
    });
    expect(activeItemsOf(staff, "/projects/p1")).toEqual({
      space: "work",
      item: null,
      work: "projects",
    });
    expect(activeItemsOf(supervisor, "/reviews/r1").item).toBe("reviews");
  });

  test("Strategy pages", () => {
    for (const path of ["/my-kpis", "/division", "/division/map", "/kpis/k1"]) {
      for (const v of [staff, supervisor, manager, adminMember]) {
        expect(activeItemsOf(v, path)).toEqual({ space: "strategy", item: "goals", work: null });
      }
    }
    expect(activeItemsOf(manager, "/overview/overdue-tasks").item).toBe("overview");
    expect(activeItemsOf(staff, "/division/members").item).toBe("members");
    expect(activeItemsOf(manager, "/divisions/d1").item).toBe("goals");
  });

  test("console pages belong to the console only for those who may use it", () => {
    expect(activeItemsOf(admin, "/admin/divisions/d1")).toEqual({
      space: "console",
      item: "admin-divisions",
      work: null,
    });
    expect(spaceOf(platformStaff, "/admin/ecopa/sync")).toBe("console");
    expect(spaceOf(staff, "/admin/users")).toBeNull();
  });

  test("notifications and settings belong to no space", () => {
    for (const path of ["/inbox", "/settings"]) expect(spaceOf(staff, path)).toBeNull();
  });

  test("everyone with an active division has the bell", () => {
    expect([staff, supervisor, manager, adminMember, admin].every(hasInbox)).toBe(true);
    expect(hasInbox(noDivision)).toBe(false);
  });
});

describe("Goals tabs", () => {
  test("My KPIs first when something is to be filled in, else the division", () => {
    expect(chosenGoalsTab(staff, null, 2)).toBe("mine");
    expect(chosenGoalsTab(staff, null, 0)).toBe("division");
    expect(chosenGoalsTab(admin, null, 2)).toBe("division");
  });

  test("the last tab wins unless it is not available", () => {
    expect(chosenGoalsTab(staff, "map", 2)).toBe("map");
    expect(chosenGoalsTab(admin, "mine", 0)).toBe("division");
  });

  test("the tab of a page", () => {
    expect(goalsTabOf("/division/map/")).toBe("map");
    expect(goalsTabOf("/objectives/o1")).toBeNull();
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

  test("the origin picks the item inside the same space only", () => {
    expect(activeItemsOf(manager, "/kpis/k1", "/overview").item).toBe("overview");
    expect(activeItemsOf(staff, "/kpis/k1", "/tasks")).toMatchObject({
      space: "strategy",
      item: "goals",
    });
    expect(activeItemsOf(manager, "/scores/u1", "/overview").item).toBe("overview");
    expect(activeItemsOf(manager, "/scores/u1", "/my-kpis").item).toBe("goals");
  });
});

describe("lists opened from another area keep that area active", () => {
  test("a filtered list from Performance keeps Performance highlighted", () => {
    for (const list of ["/division", "/division/map"]) {
      expect(activeItemsOf(manager, list, "/overview", "/overview").item).toBe("overview");
    }
    expect(activeItemsOf(manager, "/projects", "/overview", "/overview").space).toBe("work");
  });

  test("without a link origin the list owns its area", () => {
    expect(activeItemsOf(manager, "/division", "/overview", null).item).toBe("goals");
    expect(shellPathOf("/division/import", "/overview", "/overview")).toBe("/division/import");
    expect(shellPathOf("/tasks/t1", "/overview", "/overview")).toBe("/tasks/t1");
  });

  test("a task opened from the review queue keeps Reviews active", () => {
    expect(shellPathOf("/tasks/t1", null, "/reviews")).toBe("/reviews");
    expect(shellPathOf("/tasks/t1", "/reviews", null)).toBe("/tasks/t1");
    expect(activeItemsOf(supervisor, "/tasks/t1", null, "/reviews").item).toBe("reviews");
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
    expect(menuItemStaysAfterSwitch(admin, "projects", asStaff)).toBe(true);
  });

  test("an open record gives way to its list", () => {
    const listOf = (path: string) => listAfterSwitch(supervisor, path, asStaff);
    expect(listOf("/tasks/ABC-1")).toBe("/tasks");
    expect(listOf("/projects/p1")).toBe("/projects");
    expect(listOf("/projects/p1/edit")).toBe("/projects");
    for (const path of ["/kpis/k1", "/objectives/o1"]) expect(listOf(path)).toBe("/division");
    for (const path of ["/tasks", "/projects", "/projects/new", "/division/map", "/my-kpis"]) {
      expect(listOf(path)).toBeNull();
    }
  });

  test("a list the new division does not have is not opened", () => {
    const notMember = { activeDivisionId: "b", activeDivisionRole: null };
    expect(listAfterSwitch(adminMember, "/tasks/ABC-1", notMember)).toBeNull();
    expect(listAfterSwitch(adminMember, "/projects/p1", notMember)).toBe("/projects");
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
  test("records Work, Strategy and console rows for the first-paint skeleton", () => {
    expect(bootHintOf(admin)).toBe("2:4:4");
    expect(bootHintOf(adminMember)).toBe("5:4:4");
    expect(bootHintOf(manager)).toBe("5:4:0");
    expect(bootHintOf(staff)).toBe("4:2:0");
    expect(bootHintOf(noDivision)).toBe("0:0:0");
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

  test("Goals carries the number of actuals to fill in, and its space the dot", () => {
    const counts = { ...nothing, actualsToFill: 4 };
    expect(badgeCountOf("goals", counts)).toBe(4);
    expect(badgeCountOf("tasks", counts)).toBe(0);
    expect(spaceWaits(staff, "strategy", counts)).toBe(true);
    expect(spaceWaits(staff, "work", counts)).toBe(false);
  });

  test("any one source is enough, and nothing left means no dot", () => {
    expect(anythingWaiting(nothing)).toBe(false);
    expect(anythingWaiting({ ...nothing, pendingReviews: 1 })).toBe(true);
    expect(anythingWaiting({ ...nothing, inboxUnread: 1 })).toBe(true);
    expect(anythingWaiting({ ...nothing, actualsToFill: 1 })).toBe(true);
  });
});
