import { describe, expect, test } from "bun:test";

import type { Me } from "../src/api/generated/model/me";
import type { MePermissions } from "../src/api/generated/model/mePermissions";
import { areasFor, homeFor } from "../src/app/shell/shell-model";
import { activeDivisionRole, viewRole } from "../src/app/session";
import { defaultDivisionId } from "../src/shared/lookups/divisions";

const permissions = {
  manage_organization: true,
  manage_users: true,
  manage_objectives: true,
  create_projects: true,
  review_tasks: true,
  view_all_divisions: true,
  view_audit: true,
  manage_tenant: true,
  create_tasks: true,
  create_knowledge: true,
  view_dashboard: true,
  manage_platform: false,
} satisfies MePermissions;

function me(partial: Pick<Me, "tenant_role" | "memberships" | "active_division_id">): Me {
  return { ...partial, permissions } as Me;
}

const hrefs = (areas: readonly { to: string }[]) => areas.map((area) => area.to);

describe("view role", () => {
  test("tenant role wins over the membership role", () => {
    const user = me({
      tenant_role: "admin",
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "a",
    });
    expect(viewRole(user)).toBe("admin");
    expect(activeDivisionRole(user)).toBe("staff");
  });

  test("role follows the active division", () => {
    const memberships = [
      { division_id: "a", role: "supervisor" as const },
      { division_id: "b", role: "staff" as const },
    ];
    expect(viewRole(me({ tenant_role: null, memberships, active_division_id: "a" }))).toBe(
      "supervisor",
    );
    expect(viewRole(me({ tenant_role: null, memberships, active_division_id: "b" }))).toBe("staff");
  });

  test("no tenant role and no active membership has no role", () => {
    const user = me({ tenant_role: null, memberships: [], active_division_id: null });
    expect(viewRole(user)).toBeNull();
    expect(homeFor(null)).toEqual({ to: "/" });
    expect(areasFor(null, user)).toEqual([]);
  });
});

describe("navigation", () => {
  test("admins see Tasks and My KPIs only when they are members of the active division", () => {
    const member = me({
      tenant_role: "admin",
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "a",
    });
    const outsider = me({
      tenant_role: "admin",
      memberships: [{ division_id: "a", role: "staff" }],
      active_division_id: "b",
    });
    const all = (user: Me) => hrefs(areasFor("admin", user));
    expect(all(member)).toContain("/tasks");
    expect(all(member)).toContain("/my-kpis");
    expect(all(outsider)).not.toContain("/tasks");
    expect(all(outsider)).not.toContain("/my-kpis");
  });

  test("managers keep Tasks and My KPIs without membership", () => {
    const manager = me({ tenant_role: "manager", memberships: [], active_division_id: "a" });
    expect(hrefs(areasFor("manager", manager))).toEqual(
      expect.arrayContaining(["/tasks", "/my-kpis"]),
    );
  });
});

describe("defaultDivisionId", () => {
  const options = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
  ];

  test("prefers the requested division, then the active division", () => {
    expect(defaultDivisionId(options, "b", "a")).toBe("a");
    expect(defaultDivisionId(options, "b")).toBe("b");
  });

  test("ignores an active division that is not an option", () => {
    expect(defaultDivisionId(options, "z")).toBe("");
    expect(defaultDivisionId([{ id: "a", name: "A" }], "z")).toBe("a");
  });
});
