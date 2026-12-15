import { describe, expect, test } from "bun:test";

import type { TaskStatus } from "../src/api/generated/model/taskStatus";
import { planMove } from "../src/features/tasks/board/board-model";

const perms = (over: Partial<Record<string, boolean>> = {}) => ({
  can_edit: true,
  can_change_status: true,
  can_submit: true,
  can_delete: false,
  can_manage_checklist: true,
  can_track_time: true,
  can_link_knowledge: false,
  can_set_reviewers: false,
  ...over,
});

const task = (status: TaskStatus, over: Partial<Record<string, boolean>> = {}) => ({
  status,
  permissions: perms(over),
});

describe("planMove", () => {
  test("same column is a no-op", () => {
    expect(planMove(task("todo"), "todo")).toEqual({ kind: "none" });
  });

  test("todo and in progress move through a status change", () => {
    expect(planMove(task("todo"), "in_progress")).toEqual({
      kind: "status",
      status: "in_progress",
    });
    expect(planMove(task("in_progress"), "todo")).toEqual({ kind: "status", status: "todo" });
    expect(planMove(task("revision"), "in_progress")).toEqual({
      kind: "status",
      status: "in_progress",
    });
  });

  test("status changes need permission", () => {
    expect(planMove(task("todo", { can_change_status: false }), "in_progress")).toEqual({
      kind: "refuse",
      reason: "no_status_permission",
    });
  });

  test("review opens the submit dialog only with permission", () => {
    expect(planMove(task("in_progress"), "review")).toEqual({ kind: "submit" });
    expect(planMove(task("in_progress", { can_submit: false }), "review")).toEqual({
      kind: "refuse",
      reason: "no_submit_permission",
    });
  });

  test("done, revision and rejected follow a decision on tasks in review", () => {
    expect(planMove(task("review"), "done")).toEqual({ kind: "decide", decision: "approve" });
    expect(planMove(task("review"), "revision")).toEqual({
      kind: "decide",
      decision: "request_revision",
    });
    expect(planMove(task("review"), "rejected")).toEqual({ kind: "decide", decision: "reject" });
    expect(planMove(task("in_progress"), "done")).toEqual({
      kind: "refuse",
      reason: "needs_review",
    });
  });

  test("tasks in review or closed stay put otherwise", () => {
    expect(planMove(task("review"), "todo")).toEqual({ kind: "refuse", reason: "in_review" });
    expect(planMove(task("done"), "todo")).toEqual({ kind: "refuse", reason: "closed" });
    expect(planMove(task("todo"), "todo")).toEqual({ kind: "none" });
    expect(planMove(task("revision"), "todo")).toEqual({ kind: "refuse", reason: "not_allowed" });
  });
});
