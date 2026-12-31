import { describe, expect, test } from "bun:test";

import type { DivisionPermissions } from "../src/api/generated/model/divisionPermissions";
import { divisionRowActions, opensDivisionRecord } from "../src/features/org/division-row-actions";

const base: DivisionPermissions = {
  can_edit: false,
  can_change_task_prefix: false,
  can_create_objective: false,
  can_manage_members: false,
  can_manage_supervisors: false,
  can_create_project: false,
  can_create_task: false,
  can_create_knowledge: false,
  can_view_dashboard: false,
  can_manage_teams: false,
  can_archive: false,
};

const admin: DivisionPermissions = {
  ...base,
  can_edit: true,
  can_change_task_prefix: true,
  can_create_objective: true,
  can_manage_members: true,
  can_manage_supervisors: true,
  can_manage_teams: true,
  can_archive: true,
};

const manager: DivisionPermissions = {
  ...base,
  can_edit: true,
  can_create_objective: true,
  can_view_dashboard: true,
};

const none = { restore: false, rename: false, archive: false };

describe("divisionRowActions", () => {
  test("manager rows are read-only", () => {
    expect(divisionRowActions({ archived_at: null, permissions: manager })).toEqual(none);
    expect(
      divisionRowActions({ archived_at: "2026-01-01T00:00:00Z", permissions: manager }),
    ).toEqual(none);
  });

  test("supervisor managing members gets no row action", () => {
    const supervisor = { ...manager, can_manage_members: true };
    expect(divisionRowActions({ archived_at: null, permissions: supervisor })).toEqual(none);
  });

  test("admin keeps rename and archive, and restore on archived rows", () => {
    expect(divisionRowActions({ archived_at: null, permissions: admin })).toEqual({
      restore: false,
      rename: true,
      archive: true,
    });
    expect(divisionRowActions({ archived_at: "2026-01-01T00:00:00Z", permissions: admin })).toEqual(
      { restore: true, rename: false, archive: false },
    );
  });
});

describe("opensDivisionRecord", () => {
  test("archived rows open their own division record, active rows switch the active division", () => {
    expect(opensDivisionRecord({ archived_at: "2026-01-01T00:00:00Z" })).toBe(true);
    expect(opensDivisionRecord({ archived_at: null })).toBe(false);
  });
});
