import { describe, expect, test } from "bun:test";

import { statusMoveActions } from "../src/features/tasks/labels";

describe("statusMoveActions", () => {
  test("todo task can start and finish without review", () => {
    expect(statusMoveActions("todo", ["in_progress", "done"])).toEqual([
      { action: "start", target: "in_progress" },
      { action: "mark_done", target: "done" },
    ]);
  });

  test("in progress task with required review cannot be marked done", () => {
    expect(statusMoveActions("in_progress", ["todo", "review"])).toEqual([
      { action: "back_to_todo", target: "todo" },
    ]);
  });

  test("done task reopens to todo", () => {
    expect(statusMoveActions("done", ["todo"])).toEqual([{ action: "reopen", target: "todo" }]);
  });

  test("ignores the current status and review", () => {
    expect(statusMoveActions("in_progress", ["in_progress", "review"])).toEqual([]);
  });

  test("no targets, no actions", () => {
    expect(statusMoveActions("revision", [])).toEqual([]);
  });
});
