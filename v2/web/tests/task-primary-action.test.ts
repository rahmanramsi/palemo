import { describe, expect, test } from "bun:test";

import { taskPrimaryAction } from "../src/features/tasks/primary-action-model";

const base = {
  decidable: false,
  canAssign: false,
  canSubmit: true,
  canStart: true,
  canFinish: true,
  isAssignee: true,
};

describe("taskPrimaryAction", () => {
  test("rejected task offers no submit for review", () => {
    expect(taskPrimaryAction({ ...base, status: "rejected" })).toBeNull();
  });

  test("rejected task offers no start, finish or assign as primary", () => {
    expect(taskPrimaryAction({ ...base, status: "rejected", canAssign: true })).toBeNull();
    expect(
      taskPrimaryAction({ ...base, status: "rejected", canSubmit: false, canFinish: false }),
    ).toBeNull();
  });

  test("in progress assignee submits for review", () => {
    expect(taskPrimaryAction({ ...base, status: "in_progress" })).toBe("submit");
  });

  test("the decision on the page leaves no other primary action", () => {
    for (const status of ["review", "done"] as const) {
      expect(taskPrimaryAction({ ...base, status, decidable: true, canAssign: true })).toBeNull();
    }
  });

  test("assign does not push out the work of a PIC", () => {
    const pic = { ...base, canAssign: true };
    expect(taskPrimaryAction({ ...pic, status: "in_progress" })).toBe("submit");
    expect(taskPrimaryAction({ ...pic, status: "todo", canSubmit: false })).toBe("start");
    expect(
      taskPrimaryAction({ ...pic, status: "in_progress", canSubmit: false, canStart: false }),
    ).toBe("done");
  });

  test("a member who is not a PIC assigns an unassigned task", () => {
    expect(
      taskPrimaryAction({
        ...base,
        status: "todo",
        canAssign: true,
        canSubmit: false,
        isAssignee: false,
      }),
    ).toBe("assign");
  });

  test("todo assignee without submit starts", () => {
    expect(taskPrimaryAction({ ...base, status: "todo", canSubmit: false })).toBe("start");
  });
});
