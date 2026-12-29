import { describe, expect, test } from "bun:test";

import type { TaskAssignee } from "@/api/generated/model/taskAssignee";
import type { TaskPermissions } from "@/api/generated/model/taskPermissions";
import {
  TASK_UNDO_MS,
  assigneeIds,
  canUndoMove,
  canUndoPatch,
  originalPlacement,
  submittedReviewId,
  undoMoveBody,
  undoesOwnMoveToDone,
  undoPatchBody,
  undoPatchKind,
  type TaskValues,
} from "@/features/tasks/undo/task-undo-model";

const person = (id: string, is_primary = false): TaskAssignee =>
  ({ id, name: id, is_primary }) as TaskAssignee;

const values = (overrides: Partial<TaskValues> = {}): TaskValues => ({
  priority: "normal",
  project_id: null,
  kpi_id: null,
  assignees: [],
  start_date: null,
  due_date: null,
  ...overrides,
});

describe("undo toast", () => {
  test("stays 8 seconds", () => {
    expect(TASK_UNDO_MS).toBe(8000);
  });
});

describe("originalPlacement", () => {
  test("uses the cards around the task before it moved", () => {
    expect(originalPlacement(["a", "b", "c"], "b")).toEqual({ after_id: "a", before_id: "c" });
  });

  test("first and last card have one neighbour", () => {
    expect(originalPlacement(["a", "b"], "a")).toEqual({ before_id: "b" });
    expect(originalPlacement(["a", "b"], "b")).toEqual({ after_id: "a" });
  });

  test("alone or unknown has none", () => {
    expect(originalPlacement(["a"], "a")).toEqual({});
    expect(originalPlacement(["a", "b"], "x")).toEqual({});
  });
});

describe("undoMoveBody", () => {
  test("status move returns to the old status and keeps rank", () => {
    expect(
      undoMoveBody(
        { status: "todo", board_column_id: null },
        { status: "in_progress", board_column_id: null },
      ),
    ).toEqual({ status: "todo" });
  });

  test("board move returns to the old status and neighbours", () => {
    expect(
      undoMoveBody(
        { status: "todo", board_column_id: null },
        { status: "done", board_column_id: null },
        { after_id: "a", before_id: "c" },
      ),
    ).toEqual({ status: "todo", after_id: "a", before_id: "c" });
  });

  test("move into review returns to the old status and neighbours", () => {
    expect(
      undoMoveBody(
        { status: "in_progress", board_column_id: null },
        { status: "review", board_column_id: null },
        { after_id: "a" },
      ),
    ).toEqual({ status: "in_progress", after_id: "a" });
  });

  test("custom column move returns to the old column", () => {
    expect(
      undoMoveBody(
        { status: "in_progress", board_column_id: "col-1" },
        { status: "in_progress", board_column_id: "col-2" },
        { before_id: "b" },
      ),
    ).toEqual({ column_id: "col-1", before_id: "b" });
  });

  test("leaving custom columns falls back to the status", () => {
    expect(
      undoMoveBody(
        { status: "todo", board_column_id: null },
        { status: "todo", board_column_id: "col-2" },
      ),
    ).toEqual({ status: "todo" });
  });

  test("reorder returns to the old neighbours", () => {
    const place = { status: "todo" as const, board_column_id: null };
    expect(undoMoveBody(place, place, { after_id: "a", before_id: "c" })).toEqual({
      after_id: "a",
      before_id: "c",
    });
    expect(undoMoveBody(place, place, { before_id: "c" })).toEqual({ before_id: "c" });
  });

  test("nothing changed gives nothing to undo", () => {
    const place = { status: "todo" as const, board_column_id: null };
    expect(undoMoveBody(place, place)).toBeNull();
  });
});

describe("assigneeIds", () => {
  test("puts the primary PIC first", () => {
    expect(assigneeIds({ assignees: [person("b"), person("a", true)] })).toEqual(["a", "b"]);
  });
});

describe("undoPatchBody", () => {
  test("PIC change restores every PIC, primary first", () => {
    const body = undoPatchBody(
      values({ assignees: [person("a", true), person("b")] }),
      values({ assignees: [person("c", true), person("b")] }),
      { assignee_ids: ["c", "b"] },
    );
    expect(body).toEqual({ assignee_ids: ["a", "b"] });
    expect(undoPatchKind(body!, values())).toBe("pic");
  });

  test("removing every PIC restores them", () => {
    expect(
      undoPatchBody(values({ assignees: [person("a", true)] }), values(), { assignee_ids: [] }),
    ).toEqual({ assignee_ids: ["a"] });
  });

  test("first PIC restores an empty list", () => {
    expect(
      undoPatchBody(values(), values({ assignees: [person("a", true)] }), { assignee_id: "a" }),
    ).toEqual({ assignee_ids: [] });
  });

  test("priority change restores the priority", () => {
    const body = undoPatchBody(values({ priority: "low" }), values({ priority: "urgent" }), {
      priority: "urgent",
    });
    expect(body).toEqual({ priority: "low" });
    expect(undoPatchKind(body!, values())).toBe("priority");
  });

  test("a changed project or KPI is restored together, as an undo", () => {
    const moved = (before: Partial<TaskValues>, after: Partial<TaskValues>) => {
      const changes = { project_id: after.project_id ?? null, kpi_id: after.kpi_id ?? null };
      const body = undoPatchBody(values(before), values(after), changes);
      return [body, undoPatchKind(body!, values(after))];
    };
    const undo = { undo_context_change: true };
    expect(moved({}, { project_id: "p1" })).toEqual([
      { project_id: null, kpi_id: null, ...undo },
      "project",
    ]);
    expect(moved({ project_id: "p1" }, { kpi_id: "k1" })).toEqual([
      { project_id: "p1", kpi_id: null, ...undo },
      "kpi",
    ]);
    expect(moved({ kpi_id: "k1" }, { project_id: "p1" })).toEqual([
      { project_id: null, kpi_id: "k1", ...undo },
      "project",
    ]);
    expect(moved({ kpi_id: "k1" }, {})).toEqual([
      { project_id: null, kpi_id: "k1", ...undo },
      "kpi",
    ]);
  });

  test("own reviewers are restored", () => {
    const body = undoPatchBody(
      values({ reviewer_source: "task", reviewers: [person("a"), person("b")] }),
      values({ reviewer_source: "task", reviewers: [person("c")] }),
      { reviewer_ids: ["c"] },
    );
    expect(body).toEqual({ reviewer_ids: ["a", "b"] });
    expect(undoPatchKind(body!, values())).toBe("reviewer");
  });

  test("a first own reviewer goes back to the default", () => {
    expect(
      undoPatchBody(
        values({ reviewer_source: "supervisors", reviewers: [person("s")] }),
        values({ reviewer_source: "task", reviewers: [person("c")] }),
        { reviewer_ids: ["c"] },
      ),
    ).toEqual({ reviewer_ids: [] });
  });

  test("a changed default chain is not a reviewer change", () => {
    expect(
      undoPatchBody(
        values({ reviewer_source: "supervisors", reviewers: [person("s")] }),
        values({ reviewer_source: "managers", reviewers: [person("m")] }),
        { title: "New" },
      ),
    ).toBeNull();
  });

  test("list tasks without reviewers never touch them", () => {
    expect(
      undoPatchBody(
        values({ priority: "low" }),
        values({ reviewer_source: "task", reviewers: [person("c")] }),
        { priority: "medium" },
      ),
    ).toEqual({ priority: "low" });
  });

  test("dates are restored, also to none", () => {
    const start = undoPatchBody(values(), values({ start_date: "2026-12-01" }), {
      start_date: "2026-12-01",
    });
    expect(start).toEqual({ start_date: null });
    expect(undoPatchKind(start!, values())).toBe("start_date");
    const due = undoPatchBody(values({ due_date: "2026-12-05" }), values(), { due_date: null });
    expect(due).toEqual({ due_date: "2026-12-05" });
    expect(undoPatchKind(due!, values())).toBe("due_date");
  });

  test("other fields give nothing to undo", () => {
    expect(undoPatchBody(values(), values(), { title: "New" })).toBeNull();
  });

  test("a save with several changes gives nothing to undo", () => {
    const before = values({ priority: "low" });
    const after = values({ priority: "urgent", assignees: [person("a", true)] });
    expect(undoPatchBody(before, after, { priority: "urgent", title: "New" })).toBeNull();
    expect(undoPatchBody(before, after, { priority: "urgent", project_id: "p1" })).toBeNull();
    expect(undoPatchBody(before, after, { priority: "urgent", assignee_ids: ["a"] })).toBeNull();
  });
});

describe("undo the server would refuse", () => {
  const rights = (over: Partial<TaskPermissions>) => ({ permissions: over as TaskPermissions });
  const place = (status: "todo" | "done") => ({ status, board_column_id: null });

  test("a move is undone only when the old status is still reachable", () => {
    const changed = (over: Partial<TaskPermissions>) => ({ ...place("done"), ...rights(over) });
    expect(canUndoMove(place("todo"), changed({ can_move: true, move_targets: ["todo"] }))).toBe(
      true,
    );
    expect(canUndoMove(place("todo"), changed({ can_move: true, move_targets: ["review"] }))).toBe(
      false,
    );
    expect(canUndoMove(place("done"), changed({ can_move: true, move_targets: [] }))).toBe(true);
  });

  test("your own move to Done can be undone without the right to reopen", () => {
    const closed = { ...place("done"), ...rights({ can_move: false, move_targets: [] }) };
    expect(undoesOwnMoveToDone(place("todo"), closed)).toBe(true);
    expect(canUndoMove(place("todo"), closed)).toBe(true);
    const mayReopen = { ...place("done"), ...rights({ can_move: true, move_targets: ["todo"] }) };
    expect(undoesOwnMoveToDone(place("todo"), mayReopen)).toBe(false);
    const rejected = { ...closed, status: "rejected" as const };
    expect(undoesOwnMoveToDone(place("todo"), rejected)).toBe(false);
    expect(canUndoMove(place("todo"), rejected)).toBe(false);
    expect(canUndoMove(place("done"), closed)).toBe(false);
  });

  test("undo never makes you a reviewer again", () => {
    const after = (ids: string[]) => ({
      ...rights({ can_set_reviewers: true, can_edit: true }),
      reviewer_source: "task" as const,
      reviewers: ids.map((id) => ({ id, name: id })) as never,
    });
    expect(canUndoPatch({ reviewer_ids: ["me", "x"] }, after(["x"]), "me")).toBe(false);
    expect(canUndoPatch({ reviewer_ids: ["me", "x"] }, after(["me"]), "me")).toBe(true);
    expect(canUndoPatch({ reviewer_ids: ["x"] }, after(["me"]), "me")).toBe(true);
    expect(canUndoPatch({ reviewer_ids: ["y"] }, after([]), "me")).toBe(true);
    const defaults = { ...after(["me"]), reviewer_source: "supervisors" as const };
    expect(canUndoPatch({ reviewer_ids: ["me"] }, defaults, "me")).toBe(false);
  });

  test("a field needs its own permission", () => {
    expect(canUndoPatch({ priority: "low" }, rights({ can_edit: true }), "me")).toBe(true);
    expect(canUndoPatch({ priority: "low" }, rights({ can_edit: false }), "me")).toBe(false);
    expect(canUndoPatch({ reviewer_ids: [] }, rights({ can_set_reviewers: true }), "me")).toBe(
      true,
    );
    expect(canUndoPatch({ reviewer_ids: [] }, rights({ can_edit: true }), "me")).toBe(false);
    const context = { project_id: null, kpi_id: null, undo_context_change: true };
    expect(canUndoPatch(context, rights({ can_edit: true, can_change_context: true }), "me")).toBe(
      true,
    );
    expect(canUndoPatch(context, rights({ can_edit: true, can_change_context: false }), "me")).toBe(
      false,
    );
  });
});

describe("submittedReviewId", () => {
  const reviews = (statuses: string[]) =>
    ({
      reviews: statuses.map((status, i) => ({ id: `r${i}`, status })),
    }) as unknown as Parameters<typeof submittedReviewId>[1];

  test("a move into review offers the pending review", () => {
    expect(submittedReviewId(true, reviews(["approved", "pending"]))).toBe("r1");
  });

  test("other moves offer no review", () => {
    expect(submittedReviewId(false, reviews(["pending"]))).toBeNull();
  });

  test("no pending review offers nothing", () => {
    expect(submittedReviewId(true, reviews(["approved"]))).toBeNull();
  });
});
