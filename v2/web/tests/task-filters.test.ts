import { describe, expect, test } from "bun:test";

import {
  PIC_NONE,
  activeFilterCount,
  hasTaskFilters,
  picParam,
  taskFilterParams,
} from "@/features/tasks/filters/filter-model";

const id = "01a27caf-d675-7d78-84b5-29fc6e33e64f";

describe("task filter params", () => {
  test("PIC none asks for unassigned tasks, a person for that assignee", () => {
    expect(taskFilterParams({ pic: PIC_NONE })).toEqual({ unassigned: true });
    expect(taskFilterParams({ pic: id })).toEqual({ assignee_id: id });
  });

  test("every filter maps to its API parameter and empty values are left out", () => {
    expect(
      taskFilterParams({ q: "rep", due: "none", label: "l1", project: "p1", pic: undefined }),
    ).toEqual({ q: "rep", due: "none", label_id: "l1", project_id: "p1" });
    expect(taskFilterParams({})).toEqual({});
  });

  test("hasTaskFilters and activeFilterCount count only set filters", () => {
    expect(hasTaskFilters({})).toBe(false);
    expect(hasTaskFilters({ due: "today" })).toBe(true);
    expect(activeFilterCount({ label: "l", q: "x" }, ["label", "project"])).toBe(1);
  });
});

describe("URL values", () => {
  test("pic accepts a user id or none, nothing else", () => {
    expect(picParam.parse(PIC_NONE)).toBe(PIC_NONE);
    expect(picParam.parse(id)).toBe(id);
    expect(picParam.parse("me")).toBeUndefined();
    expect(picParam.parse(42)).toBeUndefined();
  });
});

describe("Tasks page filters in workspace tabs", () => {
  test("stores due, PIC (person or none) and ids; drops free text and unknown values", async () => {
    const { storedSearch } = await import("@/app/workspace-tabs/persist");
    expect(
      storedSearch("/_app/tasks/", {
        q: "budget",
        due: "week",
        pic: id,
        label: id,
        project: id,
        division: id,
        rejected: "show",
      }),
    ).toEqual({ due: "week", pic: id, label: id, project: id, division: id });
    expect(storedSearch("/_app/tasks/", { pic: PIC_NONE, due: "all" })).toEqual({ pic: PIC_NONE });
    expect(storedSearch("/_app/tasks/", { pic: "me" })).toEqual({});
  });
});
