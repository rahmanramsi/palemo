import { describe, expect, test } from "bun:test";

import { needsReview, taskPrimaryAction } from "../src/features/tasks/primary-action-model";

const base = {
  decidable: false,
  needsReview: false,
  canAssign: false,
  canSubmit: true,
  canFinish: true,
  isAssignee: true,
};

describe("taskPrimaryAction", () => {
  test("a rejected task has no primary action", () => {
    expect(taskPrimaryAction({ ...base, status: "rejected" })).toBeNull();
    expect(
      taskPrimaryAction({ ...base, status: "rejected", canAssign: true, isAssignee: false }),
    ).toBeNull();
  });

  test("a PIC finishes a task without required review from every open status", () => {
    for (const status of ["backlog", "todo", "in_progress", "blocked"] as const) {
      expect(taskPrimaryAction({ ...base, status })).toBe("done");
    }
  });

  test("a PIC submits a task that needs review", () => {
    for (const status of ["todo", "in_progress"] as const) {
      expect(taskPrimaryAction({ ...base, status, needsReview: true })).toBe("submit");
    }
  });

  test("a submitted task has no primary action until the decision", () => {
    expect(taskPrimaryAction({ ...base, status: "review" })).toBeNull();
    expect(
      taskPrimaryAction({ ...base, status: "review", needsReview: true, canSubmit: false }),
    ).toBeNull();
  });

  test("the decision on the page leaves no other primary action", () => {
    for (const status of ["review", "done"] as const) {
      expect(taskPrimaryAction({ ...base, status, decidable: true, canAssign: true })).toBeNull();
    }
  });

  test("an unassigned task is assigned first", () => {
    expect(taskPrimaryAction({ ...base, status: "todo", canAssign: true, isAssignee: false })).toBe(
      "assign",
    );
  });

  test("a member who is not a PIC has no primary action on an assigned task", () => {
    expect(taskPrimaryAction({ ...base, status: "in_progress", isAssignee: false })).toBeNull();
  });
});

describe("needsReview", () => {
  const task = {
    status: "in_progress",
    review_required: false,
    revision_requested: false,
    reviews: [],
  } as const;

  test("follows the setting and a requested revision", () => {
    expect(needsReview(task)).toBe(false);
    expect(needsReview({ ...task, review_required: true })).toBe(true);
    expect(needsReview({ ...task, revision_requested: true })).toBe(true);
  });

  test("an approved task is not submitted again", () => {
    const done = { ...task, status: "done", review_required: true } as const;
    expect(needsReview({ ...done, reviews: [{ status: "approved" }] })).toBe(false);
    expect(needsReview(done)).toBe(true);
  });
});
