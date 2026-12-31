import { describe, expect, test } from "bun:test";

import type { MePermissions } from "../src/api/generated/model/mePermissions";
import type { ShellViewer } from "../src/app/shell/shell-model";
import { addressToKeep, lastAppSpaceOf, mayReopen } from "../src/app/shell/spaces/address";
import {
  parseSpaces,
  rememberedAddress,
  storableAddress,
  withAddress,
} from "../src/app/shell/spaces/memory";

const viewer = (partial: Partial<ShellViewer>): ShellViewer => ({
  tenantRole: null,
  activeDivisionId: "a",
  activeDivisionRole: "staff",
  platformAdmin: false,
  permissions: {} as MePermissions,
  ...partial,
});
const staff = viewer({});
const empty = parseSpaces(null);

describe("what is kept", () => {
  test("the address without forms, dialogs and panels", () => {
    expect(addressToKeep("/tasks", "?view=board&new=task")).toBe("/tasks?view=board");
    expect(addressToKeep("/projects/new", "")).toBeNull();
    expect(addressToKeep("/goals", "")).toBeNull();
  });

  test("the panel beside the page, except where it fills the screen", () => {
    const panel = "?week=2027-W01&show=person.1";
    expect(addressToKeep("/workload", panel)).toBe("/workload?week=2027-W01&show=person.1");
    expect(addressToKeep("/workload", panel, true)).toBe("/workload?week=2027-W01");
    expect(addressToKeep("/my-kpis", "?year=2026&kpi=1&at=2026-10-01", true)).toBe(
      "/my-kpis?year=2026",
    );
  });

  test("only addresses inside the app", () => {
    expect(storableAddress("/tasks?q=a")).toBe("/tasks?q=a");
    for (const value of ["//example.com", "/\\example.com", "https://example.com", "/a\n", 1, null])
      expect(storableAddress(value)).toBeNull();
  });

  test("one address per space and division", () => {
    const memory = withAddress(
      withAddress(empty, "work", "a", "/tasks?q=1"),
      "work",
      "b",
      "/projects",
    );
    expect(rememberedAddress(memory, "work", "a")).toBe("/tasks?q=1");
    expect(rememberedAddress(memory, "work", "b")).toBe("/projects");
    expect(rememberedAddress(memory, "strategy", "a")).toBeNull();
    expect(parseSpaces(JSON.stringify(memory))).toEqual(memory);
    expect(rememberedAddress(withAddress(memory, "work", "a", null), "work", "a")).toBeNull();
  });

  test("broken or changed storage is ignored", () => {
    for (const raw of ["{", "[]", '{"divisions":[1,{"id":2}],"space":"x"}'])
      expect(parseSpaces(raw)).toEqual(empty);
  });
});

describe("what may reopen", () => {
  test("only pages of that space the viewer has", () => {
    expect(mayReopen(staff, "work", "/tasks?view=board")).toBe(true);
    expect(mayReopen(staff, "strategy", "/overview")).toBe(false);
    expect(mayReopen(staff, "work", "/knowledge")).toBe(false);
    expect(mayReopen(staff, "console", "/admin/users")).toBe(false);
  });

  test("the app opens in the last space, or in the home space", () => {
    expect(lastAppSpaceOf(staff, { ...empty, space: "knowledge" })).toBe("knowledge");
    expect(lastAppSpaceOf(staff, empty)).toBe("work");
  });
});
