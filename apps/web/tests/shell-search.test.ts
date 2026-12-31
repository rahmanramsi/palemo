import { describe, expect, test } from "bun:test";

import type { MePermissions } from "../src/api/generated/model/mePermissions";
import { matchesPage, searchPagesOf } from "../src/app/shell/search/pages";
import { SEARCH_MAX_LENGTH, searchText } from "../src/app/shell/search/search-text";
import type { ShellViewer } from "../src/app/shell/shell-model";

const viewer = (partial: Partial<ShellViewer>): ShellViewer => ({
  tenantRole: null,
  activeDivisionId: "a",
  activeDivisionRole: "staff",
  platformAdmin: false,
  permissions: {} as MePermissions,
  ...partial,
});
const keys = (partial: Partial<ShellViewer>) => searchPagesOf(viewer(partial)).map((p) => p.key);

describe("pages in search", () => {
  test("staff see their own pages only", () => {
    const pages = keys({});
    expect(pages).toEqual([
      "tasks",
      "my-kpis",
      "knowledge",
      "division",
      "tasks-assigned",
      "tasks-followed",
      "projects",
      "division-members",
      "division-kpis",
      "inbox",
      "settings",
    ]);
  });

  test("actions and restricted pages follow the permissions", () => {
    const permissions = { create_projects: true, view_dashboard: true } as MePermissions;
    const pages = keys({ activeDivisionRole: "supervisor", permissions });
    expect(pages).toContain("projects-new");
    expect(pages).toContain("overdue-tasks");
    expect(pages).not.toContain("users");
    expect(pages).not.toContain("account-sync");
  });

  test("without a division only Knowledge and settings remain", () => {
    expect(keys({ activeDivisionId: null, activeDivisionRole: null })).toEqual([
      "knowledge",
      "settings",
    ]);
  });

  test("no page appears twice", () => {
    const permissions = {
      manage_organization: true,
      manage_users: true,
      view_audit: true,
      manage_tenant: true,
      view_dashboard: true,
      review_tasks: true,
      manage_platform: true,
    } as MePermissions;
    const pages = keys({ tenantRole: "admin", platformAdmin: true, permissions });
    expect(new Set(pages).size).toBe(pages.length);
  });
});

describe("page matching", () => {
  test("every word must occur, without case or accents", () => {
    expect(matchesPage("Antrean review", "REV antr")).toBe(true);
    expect(matchesPage("Évaluation", "eval")).toBe(true);
    expect(matchesPage("Antrean review", "review kpi")).toBe(false);
    expect(matchesPage("Tasks", "")).toBe(true);
  });
});

test("search text is trimmed and bounded", () => {
  expect(searchText("  ab  ")).toBe("ab");
  expect(searchText("x".repeat(200))).toHaveLength(SEARCH_MAX_LENGTH);
});
