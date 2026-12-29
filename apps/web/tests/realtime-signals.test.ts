import { describe, expect, test } from "bun:test";

import {
  addSignal,
  batchMatcher,
  emptyBatch,
  isEmptyBatch,
  mayChangeScores,
  parseSignal,
} from "../src/app/realtime/signals";

const task = "0193b5e2-7c1a-7d2e-9f00-1a2b3c4d5e6f";
const other = "0193b5e2-7c1a-7d2e-9f00-ffffffffffff";

describe("parseSignal", () => {
  test("reads ids from task, comment, attachment and board events", () => {
    expect(parseSignal("task.changed", JSON.stringify({ id: task }))).toEqual({
      kind: "task",
      id: task,
    });
    expect(parseSignal("task.comments", JSON.stringify({ id: task }))).toEqual({
      kind: "comments",
      id: task,
    });
    expect(parseSignal("task.attachments", JSON.stringify({ id: task }))).toEqual({
      kind: "attachments",
      id: task,
    });
    expect(parseSignal("board.changed", JSON.stringify({ id: task }))).toEqual({
      kind: "board",
      id: task,
    });
  });

  test("rejects malformed payloads and unknown events", () => {
    expect(parseSignal("task.changed", "{")).toBeNull();
    expect(parseSignal("task.changed", JSON.stringify({ id: "../me" }))).toBeNull();
    expect(parseSignal("task.changed", "null")).toBeNull();
    expect(parseSignal("whatever", "{}")).toBeNull();
  });

  test("inbox and resync carry no id", () => {
    expect(parseSignal("inbox.changed", "{}")).toEqual({ kind: "inbox" });
    expect(parseSignal("resync", "")).toEqual({ kind: "resync" });
  });
});

describe("batchMatcher", () => {
  test("a task signal refreshes lists and that task only", () => {
    const batch = emptyBatch();
    addSignal(batch, { kind: "task", id: task });
    const match = batchMatcher(batch);
    expect(match(["/api/v1/tasks", { assignee: "me" }])).toBe(true);
    expect(match([`/api/v1/tasks/${task}`])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/activity`])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/feed`, "infinite", 3])).toBe(true);
    expect(match([`/api/v1/tasks/${other}/feed`])).toBe(false);
    expect(match(["/api/v1/me/reviews"])).toBe(true);
    expect(match(["/api/v1/me/pins", { division_id: task }])).toBe(true);
    expect(match(["/api/v1/me"])).toBe(true);
    expect(match([`/api/v1/tasks/${other}`])).toBe(false);
    expect(match([`/api/v1/tasks/${task}/comments`])).toBe(false);
    expect(match([`/api/v1/tasks/${task}/attachments`])).toBe(false);
    expect(match(["/api/v1/me/notifications"])).toBe(false);
  });

  test("an attachment signal refreshes that task's attachments only", () => {
    const batch = emptyBatch();
    addSignal(batch, { kind: "attachments", id: task });
    expect(isEmptyBatch(batch)).toBe(false);
    const match = batchMatcher(batch);
    expect(match([`/api/v1/tasks/${task}/attachments`])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/attachments/x/file`])).toBe(true);
    expect(match([`/api/v1/tasks/${other}/attachments`])).toBe(false);
    expect(match([`/api/v1/tasks/${task}`])).toBe(false);
    expect(match([`/api/v1/tasks/${task}/comments`])).toBe(false);
    expect(match(["/api/v1/tasks"])).toBe(false);
  });

  test("comment, board and inbox signals stay narrow", () => {
    const batch = emptyBatch();
    addSignal(batch, { kind: "comments", id: task });
    addSignal(batch, { kind: "board", id: other });
    addSignal(batch, { kind: "inbox" });
    const match = batchMatcher(batch);
    expect(match([`/api/v1/tasks/${task}/comments`, {}])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/comments/x/revisions`])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/feed`])).toBe(true);
    expect(match([`/api/v1/projects/${other}/board-columns`])).toBe(true);
    expect(match(["/api/v1/me/notifications/unread-count"])).toBe(true);
    expect(match(["/api/v1/me/snoozes", {}, "infinite"])).toBe(true);
    expect(match([`/api/v1/me/snoozes/${task}`, {}])).toBe(true);
    expect(match(["/api/v1/tasks"])).toBe(false);
    expect(match(["/api/v1/me/notifications-other"])).toBe(false);
  });

  test("resync matches everything and empty batches are detected", () => {
    const batch = emptyBatch();
    expect(isEmptyBatch(batch)).toBe(true);
    addSignal(batch, { kind: "resync" });
    expect(isEmptyBatch(batch)).toBe(false);
    expect(batchMatcher(batch)(["/api/v1/kpis"])).toBe(true);
    expect(batchMatcher(batch)([42])).toBe(true);
  });

  test("polling refreshes live task and inbox queries", () => {
    const batch = emptyBatch();
    addSignal(batch, { kind: "poll" });
    const match = batchMatcher(batch);
    expect(match([`/api/v1/tasks/${task}/comments`])).toBe(true);
    expect(match(["/api/v1/me/notifications/unread-count"])).toBe(true);
    expect(match(["/api/v1/me/snoozes", {}])).toBe(true);
    expect(match(["/api/v1/kpis"])).toBe(false);
  });

  test("inbox signals and polling refresh the review number in /me, comments do not", () => {
    for (const kind of ["inbox", "poll"] as const) {
      const batch = emptyBatch();
      addSignal(batch, { kind });
      expect(batchMatcher(batch)(["/api/v1/me"])).toBe(true);
      expect(batchMatcher(batch)(["/api/v1/me/notifications/unread-count", {}])).toBe(true);
    }
    const comments = emptyBatch();
    addSignal(comments, { kind: "comments", id: task });
    expect(batchMatcher(comments)(["/api/v1/me"])).toBe(false);
  });
});

describe("mayChangeScores", () => {
  const batchOf = (signal: Parameters<typeof addSignal>[1]) => {
    const batch = emptyBatch();
    addSignal(batch, signal);
    return batch;
  };

  test("task changes and polling can move a score", () => {
    expect(mayChangeScores(batchOf({ kind: "task", id: task }))).toBe(true);
    expect(mayChangeScores(batchOf({ kind: "poll" }))).toBe(true);
  });

  test("comments, files, columns and the inbox cannot", () => {
    for (const kind of ["comments", "attachments", "board"] as const) {
      expect(mayChangeScores(batchOf({ kind, id: task }))).toBe(false);
    }
    expect(mayChangeScores(batchOf({ kind: "inbox" }))).toBe(false);
  });
});
