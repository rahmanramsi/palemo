import { describe, expect, test } from "bun:test";

import type { Task } from "@/api/generated/model/task";
import {
  canCreateSubtask,
  isSubtaskFinished,
  mergeSubtasks,
  parentActions,
  parentCandidates,
  showsSubtasks,
  subtaskCreateBody,
  visibleSubtasks,
  type SubtaskParent,
} from "@/features/tasks/subtasks/subtask-model";

function parent(overrides: Partial<SubtaskParent> = {}): SubtaskParent {
  return {
    id: "p1",
    division_id: "d1",
    parent_task_id: null,
    assignees: [],
    subtasks: [],
    permissions: { can_create_subtask: true } as SubtaskParent["permissions"],
    ...overrides,
  };
}

const task = (id: string) => ({ id }) as Task;

describe("subtask model", () => {
  test("a sub-task never shows the section or the create row", () => {
    const sub = parent({ parent_task_id: "p0", subtasks: [task("x")] });
    expect(showsSubtasks(sub)).toBe(false);
    expect(canCreateSubtask(sub)).toBe(false);
  });

  test("section shows with rows or with the create permission", () => {
    expect(showsSubtasks(parent())).toBe(true);
    const readOnly = parent({ permissions: undefined });
    expect(showsSubtasks(readOnly)).toBe(false);
    expect(showsSubtasks({ ...readOnly, subtasks: [task("a")] })).toBe(true);
    expect(canCreateSubtask(readOnly)).toBe(false);
  });

  test("create body prefills the parent PICs, primary first, and no context", () => {
    const body = subtaskCreateBody(
      parent({
        assignees: [
          { id: "u2", name: "B", is_primary: false },
          { id: "u1", name: "A", is_primary: true },
        ],
      }),
      "  Write  ",
    );
    expect(body).toEqual({
      division_id: "d1",
      parent_task_id: "p1",
      title: "Write",
      assignee_ids: ["u1", "u2"],
    });
    expect(subtaskCreateBody(parent(), "x").assignee_ids).toEqual([]);
  });

  test("merging pages keeps order and drops duplicates", () => {
    expect(mergeSubtasks([task("a"), task("b")], [task("b"), task("c")]).map((t) => t.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  test("archived sub-tasks are hidden unless the parent is archived", () => {
    const rows = [
      { id: "a", archived_at: null },
      { id: "b", archived_at: "2026-12-01T00:00:00Z" },
    ] as Task[];
    expect(visibleSubtasks({ archived_at: null }, rows).map((r) => r.id)).toEqual(["a"]);
    expect(visibleSubtasks({ archived_at: "2026-12-01T00:00:00Z" }, rows).map((r) => r.id)).toEqual(
      ["a", "b"],
    );
  });

  test("done and rejected sub-tasks count as finished", () => {
    expect(isSubtaskFinished({ status: "done" })).toBe(true);
    expect(isSubtaskFinished({ status: "rejected" })).toBe(true);
    expect(isSubtaskFinished({ status: "in_progress" })).toBe(false);
  });

  test("parent actions follow can_set_parent and the current parent", () => {
    const perms = (can: boolean) => ({ can_set_parent: can }) as SubtaskParent["permissions"];
    const none: Task[] = [];
    const child = [{ id: "c1" } as Task];
    expect(
      parentActions({ parent_task_id: null, permissions: perms(true), subtasks: none }),
    ).toEqual(["set"]);
    expect(
      parentActions({ parent_task_id: null, permissions: perms(true), subtasks: child }),
    ).toEqual([]);
    expect(
      parentActions({ parent_task_id: "p0", permissions: perms(true), subtasks: none }),
    ).toEqual(["remove"]);
    expect(
      parentActions({ parent_task_id: null, permissions: perms(false), subtasks: none }),
    ).toEqual([]);
    expect(parentActions({ parent_task_id: "p0", permissions: undefined, subtasks: none })).toEqual(
      [],
    );
  });

  test("parent candidates exclude the task, its parent, sub-tasks, archived and other divisions", () => {
    const row = (id: string, over: Partial<Task> = {}) =>
      ({ id, division_id: "d1", parent_task_id: null, archived_at: null, ...over }) as Task;
    const rows = [
      row("self"),
      row("current"),
      row("sub", { parent_task_id: "x" }),
      row("archived", { archived_at: "2026-12-01T00:00:00Z" }),
      row("other", { division_id: "d2" }),
      row("ok"),
    ];
    const self = { id: "self", division_id: "d1", parent_task_id: "current" };
    expect(parentCandidates(self, rows).map((r) => r.id)).toEqual(["ok"]);
  });
});
