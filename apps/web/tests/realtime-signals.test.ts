import { describe, expect, test } from "bun:test";

import type { Me } from "../src/api/generated/model/me";
import {
  searchesTasks,
  addSignal,
  batchMatcher,
  countsReviews,
  createPinMemory,
  emptyBatch,
  isEmptyBatch,
  mayChangeKnowledgeLists,
  mayChangeTaskTotals,
  parseSignal,
  pinsAnyOf,
  showsKnowledgeLists,
  showsOpenTaskCounts,
  showsProjectCounts,
  showsReviewCounts,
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
  test("a task signal refreshes that task and leaves /me, the bell and task lists alone", () => {
    const batch = emptyBatch();
    addSignal(batch, { kind: "task", id: task });
    const match = batchMatcher(batch);
    expect(match(["/api/v1/tasks", { assignee: "me" }])).toBe(false);
    expect(match([`/api/v1/tasks/${task}`])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/activity`])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/feed`, "infinite", 3])).toBe(true);
    expect(match([`/api/v1/tasks/${other}/feed`])).toBe(false);
    expect(match(["/api/v1/me/reviews"])).toBe(true);
    expect(match(["/api/v1/me/pins", { division_id: task }])).toBe(false);
    expect(match(["/api/v1/me"])).toBe(false);
    expect(match([`/api/v1/tasks/${other}`])).toBe(false);
    expect(match([`/api/v1/tasks/${task}/comments`])).toBe(false);
    expect(match([`/api/v1/tasks/${task}/attachments`])).toBe(false);
    expect(match(["/api/v1/me/notifications"])).toBe(false);
    expect(match(["/api/v1/me/notifications/unread-count", {}])).toBe(false);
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
    expect(match(["/api/v1/tasks", { sort: "board" }])).toBe(false);
    expect(match(["/api/v1/projects", { fields: "compact" }])).toBe(false);
    expect(match(["/api/v1/me/notifications-other"])).toBe(false);
  });

  test("comments and the inbox refresh the unread mark of the review queue", () => {
    for (const signal of [{ kind: "comments", id: task }, { kind: "inbox" }] as const) {
      const batch = emptyBatch();
      addSignal(batch, signal);
      const match = batchMatcher(batch);
      expect(match(["/api/v1/tasks", { division_id: other }, "infinite"])).toBe(false);
      expect(match(["/api/v1/me/reviews", { status: "pending" }])).toBe(true);
      expect(match(["/api/v1/tasks", { sort: "board" }, "board"])).toBe(false);
      expect(match(["/api/v1/tasks", { parent_id: task }])).toBe(false);
      expect(match([`/api/v1/tasks/${other}`])).toBe(false);
    }
  });

  test("a task signal refreshes who follows the task", () => {
    const batch = emptyBatch();
    addSignal(batch, { kind: "task", id: task });
    const match = batchMatcher(batch);
    expect(match([`/api/v1/tasks/${task}/follow`])).toBe(true);
    expect(match([`/api/v1/tasks/${task}/followers`, { limit: 50 }])).toBe(true);
    expect(match([`/api/v1/tasks/${other}/follow`])).toBe(false);
  });

  test("a searched task list is recognized", () => {
    expect(searchesTasks(["/api/v1/tasks", { q: "ab", sort: "board" }])).toBe(true);
    expect(searchesTasks(["/api/v1/tasks", { sort: "board" }])).toBe(false);
    expect(searchesTasks(["/api/v1/search", { q: "ab" }])).toBe(false);
  });

  test("only people who may decide reviews follow the number of waiting reviews", () => {
    const me = (change: object) =>
      ({
        tenant_role: null,
        pending_reviews_count: 0,
        memberships: [],
        ...change,
      }) as unknown as Me;
    expect(countsReviews(undefined)).toBe(false);
    expect(countsReviews(me({ memberships: [{ role: "staff" }] }))).toBe(false);
    expect(countsReviews(me({ memberships: [{ role: "supervisor" }] }))).toBe(true);
    expect(countsReviews(me({ tenant_role: "manager" }))).toBe(true);
    expect(countsReviews(me({ pending_reviews_count: 1 }))).toBe(true);
    expect(showsReviewCounts(["/api/v1/me"])).toBe(true);
    expect(showsReviewCounts(["/api/v1/me/notifications/unread-count", {}])).toBe(true);
    expect(showsReviewCounts(["/api/v1/me/notifications"])).toBe(false);
  });

  test("pins are read again only when a pinned task changed", () => {
    const pins = { items: [{ id: other, item_type: "task", item_id: task }] };
    expect(pinsAnyOf(pins, new Set([task]))).toBe(true);
    expect(pinsAnyOf(pins, new Set([other]))).toBe(false);
    expect(pinsAnyOf(undefined, new Set([task]))).toBe(false);
  });

  test("project lists are left to the slower project count refresh", () => {
    expect(showsProjectCounts(["/api/v1/projects", { fields: "compact" }])).toBe(true);
    expect(showsProjectCounts(["/api/v1/projects", { sort: "name" }])).toBe(false);
    expect(showsProjectCounts([`/api/v1/projects/${other}`])).toBe(true);
    expect(showsProjectCounts([`/api/v1/projects/${other}/board-columns`])).toBe(false);
    for (const signal of [{ kind: "task", id: task }, { kind: "poll" }] as const) {
      const batch = emptyBatch();
      addSignal(batch, signal);
      expect(mayChangeTaskTotals(batch)).toBe(true);
      const match = batchMatcher(batch);
      expect(match(["/api/v1/projects", { fields: "compact" }])).toBe(false);
      expect(match(["/api/v1/projects", { sort: "name" }])).toBe(false);
      expect(match(["/api/v1/search", { q: "ab" }])).toBe(false);
    }
  });

  test("only people lists of a division carry open task counts", () => {
    expect(showsOpenTaskCounts(["/api/v1/people", { division_id: other }])).toBe(true);
    expect(showsOpenTaskCounts(["/api/v1/people", { division_id: other, purpose: "x" }])).toBe(
      false,
    );
    expect(showsOpenTaskCounts(["/api/v1/people", {}])).toBe(false);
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

describe("mayChangeTaskTotals", () => {
  const batchOf = (signal: Parameters<typeof addSignal>[1]) => {
    const batch = emptyBatch();
    addSignal(batch, signal);
    return batch;
  };

  test("task changes and polling can move scores and task counts", () => {
    expect(mayChangeTaskTotals(batchOf({ kind: "task", id: task }))).toBe(true);
    expect(mayChangeTaskTotals(batchOf({ kind: "poll" }))).toBe(true);
  });

  test("comments, files, columns and the inbox cannot", () => {
    for (const kind of ["comments", "attachments", "board"] as const) {
      expect(mayChangeTaskTotals(batchOf({ kind, id: task }))).toBe(false);
    }
    expect(mayChangeTaskTotals(batchOf({ kind: "inbox" }))).toBe(false);
  });
});

describe("createPinMemory", () => {
  const pinned = { items: [{ id: other, item_type: "task", item_id: task }] };

  test("a pin that vanished with its task is read again when the task comes back", () => {
    const memory = createPinMemory();
    memory.remember(pinned, new Set([task]), 0);
    memory.remember({ items: [] }, new Set([task]), 60_000);
    expect(memory.recalls(new Set([task]), 60_000)).toBe(true);
    expect(memory.recalls(new Set([other]), 60_000)).toBe(false);
  });

  test("forgets after the restore window and when cleared", () => {
    const memory = createPinMemory();
    memory.remember(pinned, new Set([task]), 0);
    expect(memory.recalls(new Set([task]), 75_000)).toBe(false);
    memory.remember(pinned, new Set([task]), 80_000);
    memory.clear();
    expect(memory.recalls(new Set([task]), 80_000)).toBe(false);
  });

  test("ignores tasks that are not pinned", () => {
    const memory = createPinMemory();
    memory.remember(pinned, new Set([other]), 0);
    expect(memory.recalls(new Set([other]), 0)).toBe(false);
  });
});

describe("knowledge signals", () => {
  const signal = (event: string) => {
    const batch = emptyBatch();
    const read = parseSignal(event, JSON.stringify({ id: task }));
    if (read) addSignal(batch, read);
    return batch;
  };

  test("a changed document refreshes that document and its versions only", () => {
    const batch = signal("knowledge.changed");
    expect(isEmptyBatch(batch)).toBe(false);
    const match = batchMatcher(batch);
    expect(match([`/api/v1/knowledge/${task}`])).toBe(true);
    expect(match([`/api/v1/knowledge/${task}/activity`, "infinite", 3])).toBe(true);
    expect(match([`/api/v1/knowledge/${task}/document/versions`, { limit: 10 }])).toBe(true);
    expect(match([`/api/v1/knowledge/${other}`])).toBe(false);
    expect(match([`/api/v1/knowledge/${task}/comments`])).toBe(false);
    expect(match(["knowledge-content", task])).toBe(false);
  });

  test("a comment refreshes the comments of that document", () => {
    const match = batchMatcher(signal("knowledge.comments"));
    expect(match([`/api/v1/knowledge/${task}/comments`, "all"])).toBe(true);
    expect(match([`/api/v1/knowledge/${task}`])).toBe(false);
  });

  test("lists wait for their own slower refresh", () => {
    const batch = signal("knowledge.changed");
    expect(mayChangeKnowledgeLists(batch)).toBe(true);
    const match = batchMatcher(batch);
    for (const path of ["knowledge", "me/shared-knowledge", "me/recent-knowledge"]) {
      expect(match([`/api/v1/${path}`])).toBe(false);
      expect(showsKnowledgeLists([`/api/v1/${path}`, { limit: 50 }])).toBe(true);
    }
  });

  test("polling covers documents, lists and comments", () => {
    const batch = emptyBatch();
    addSignal(batch, { kind: "poll" });
    const match = batchMatcher(batch);
    for (const path of [
      "knowledge",
      `knowledge/${task}`,
      `knowledge/${task}/comments`,
      "me/shared-knowledge",
      "me/recent-knowledge",
    ])
      expect(match([`/api/v1/${path}`])).toBe(true);
  });
});
