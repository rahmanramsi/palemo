import { describe, expect, test } from "bun:test";

import { addableProperties, hasProperty } from "../src/features/tasks/detail/property-model";

type PropertyTask = Parameters<typeof addableProperties>[0];

function task(over: Partial<PropertyTask> = {}, can = true): PropertyTask {
  return {
    status: "in_progress",
    labels: [],
    start_date: null,
    priority: "normal",
    review_required: false,
    reviewer_source: "supervisors",
    parent_task_id: null,
    division_id: "d1",
    context: { type: "standalone", project_id: null, kpi_id: null },
    permissions: { can_edit: can, can_label: can, can_set_reviewers: can },
    ...over,
  } as unknown as PropertyTask;
}

describe("task properties", () => {
  test("empty properties are hidden and normal priority counts as empty", () => {
    const empty = task();
    for (const p of ["labels", "start_date", "priority", "reviewers", "part_of"] as const)
      expect(hasProperty(empty, p)).toBe(false);
    expect(hasProperty(task({ priority: "high" }), "priority")).toBe(true);
    expect(hasProperty(task({ start_date: "2026-12-01" }), "start_date")).toBe(true);
  });

  test("the reviewer shows when required, under review or chosen for this task", () => {
    expect(hasProperty(task({ review_required: true }), "reviewers")).toBe(true);
    expect(hasProperty(task({ status: "review" }), "reviewers")).toBe(true);
    expect(hasProperty(task({ reviewer_source: "task" }), "reviewers")).toBe(true);
  });

  test("someone who cannot edit gets no properties to add", () => {
    expect(addableProperties(task({}, false))).toEqual([]);
  });

  test("a shown property is not offered again", () => {
    expect(addableProperties(task({ start_date: "2026-12-01" }))).not.toContain("start_date");
    expect(addableProperties(task())).toContain("start_date");
  });
});
