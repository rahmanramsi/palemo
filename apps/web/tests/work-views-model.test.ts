import { describe, expect, test } from "bun:test";

import { taskFilterParams } from "../src/features/tasks/filters/filter-model";
import {
  lockedFilterKeys,
  switchedViewSearch,
  workViewFilters,
  workViewOf,
  workViewSearch,
} from "../src/features/tasks/work-views/model";

const me = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";

describe("switchedViewSearch", () => {
  const current = {
    view: "followed",
    mode: "list",
    q: "a",
    due: "overdue",
    pic: other,
    new: "task",
  };

  test("switching the view keeps the search and the filters", () => {
    expect(switchedViewSearch("all", current)).toEqual({
      mode: "list",
      q: "a",
      due: "overdue",
      pic: other,
    });
    expect(switchedViewSearch("followed", {})).toEqual({ view: "followed" });
  });

  test("switching the view stays at the same calendar date", () => {
    const place = { mode: "calendar", month: "2027-01", since: "2026-12-28" };
    expect(switchedViewSearch("assigned", place)).toEqual({ view: "assigned", ...place });
    expect(switchedViewSearch("all", { mode: "calendar", week: "2027-01-04" })).toEqual({
      mode: "calendar",
      week: "2027-01-04",
    });
  });

  test("the assigned view drops the PIC filter", () => {
    expect(switchedViewSearch("assigned", current)).toEqual({
      view: "assigned",
      mode: "list",
      q: "a",
      due: "overdue",
    });
  });
});

describe("workViewOf", () => {
  test("assigned and followed are the built-in view parameters", () => {
    expect(workViewOf("assigned")).toBe("assigned");
    expect(workViewOf("followed")).toBe("followed");
    expect(workViewOf(undefined)).toBe("all");
    expect(workViewOf("mine")).toBe("all");
    expect(workViewOf("board")).toBe("all");
    expect(workViewOf(1)).toBe("all");
  });

  test("all has no parameter", () => {
    expect(workViewSearch("all")).toEqual({});
    expect(workViewSearch("assigned")).toEqual({ view: "assigned" });
    expect(workViewSearch("followed")).toEqual({ view: "followed" });
  });
});

describe("workViewFilters", () => {
  test("assigned always asks for the viewer as PIC", () => {
    expect(taskFilterParams(workViewFilters("assigned", {}, me))).toEqual({ assignee_id: me });
  });

  test("the PIC filter cannot remove or widen the assigned condition", () => {
    for (const pic of [undefined, other, "none"]) {
      const params = taskFilterParams(workViewFilters("assigned", { pic }, me));
      expect(params.assignee_id).toBe(me);
      expect(params.unassigned).toBeUndefined();
    }
  });

  test("other filters still narrow the assigned view", () => {
    const params = taskFilterParams(
      workViewFilters("assigned", { q: "x", due: "today", label: other, project: other }, me),
    );
    expect(params).toEqual({
      q: "x",
      due: "today",
      label_id: other,
      project_id: other,
      assignee_id: me,
    });
  });

  test("all keeps the PIC filter as chosen", () => {
    expect(workViewFilters("all", { pic: other }, me)).toEqual({ pic: other });
    expect(workViewFilters("all", {}, me)).toEqual({});
  });

  test("assigned locks the PIC filter", () => {
    expect(lockedFilterKeys("assigned")).toEqual(["pic"]);
    expect(lockedFilterKeys("all")).toEqual([]);
    expect(lockedFilterKeys("followed")).toEqual([]);
  });

  test("followed always asks for followed tasks", () => {
    expect(taskFilterParams(workViewFilters("followed", {}, me))).toEqual({ followed: true });
  });

  test("other filters narrow the followed view without removing it", () => {
    for (const pic of [undefined, other, "none"]) {
      const params = taskFilterParams(
        workViewFilters("followed", { pic, q: "x", due: "week", label: other, project: other }, me),
      );
      expect(params.followed).toBe(true);
      expect(params.q).toBe("x");
      expect(params.due).toBe("week");
      expect(params.label_id).toBe(other);
      expect(params.project_id).toBe(other);
    }
    expect(taskFilterParams(workViewFilters("followed", { pic: other }, me)).assignee_id).toBe(
      other,
    );
    expect(taskFilterParams(workViewFilters("followed", { pic: "none" }, me)).unassigned).toBe(
      true,
    );
  });

  test("all and assigned never ask for followed tasks", () => {
    expect(taskFilterParams(workViewFilters("all", {}, me)).followed).toBeUndefined();
    expect(taskFilterParams(workViewFilters("assigned", {}, me)).followed).toBeUndefined();
  });
});
