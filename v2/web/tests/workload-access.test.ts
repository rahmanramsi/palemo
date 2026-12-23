import { describe, expect, test } from "bun:test";

import type { MePermissions } from "../src/api/generated/model/mePermissions";
import { canOpenWorkload } from "../src/features/dashboard/workload-division";

const permissions = (viewDashboard: boolean) =>
  ({ view_dashboard: viewDashboard }) as MePermissions;

describe("canOpenWorkload", () => {
  test("supervisors open Workload without the organization dashboard flag", () => {
    expect(
      canOpenWorkload({
        permissions: permissions(false),
        memberships: [{ division_id: "a", role: "supervisor" }],
      }),
    ).toBe(true);
  });

  test("managers and admins open it through the dashboard flag", () => {
    expect(canOpenWorkload({ permissions: permissions(true), memberships: [] })).toBe(true);
  });

  test("staff do not", () => {
    expect(
      canOpenWorkload({
        permissions: permissions(false),
        memberships: [{ division_id: "a", role: "staff" }],
      }),
    ).toBe(false);
  });
});
