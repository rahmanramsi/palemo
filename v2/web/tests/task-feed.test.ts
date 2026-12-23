import { setupI18n } from "@lingui/core";
import { describe, expect, test } from "bun:test";

import type { ActivityEntry } from "../src/api/generated/model/activityEntry";
import type { TaskFeedItem } from "../src/api/generated/model/taskFeedItem";
import { activitySentence } from "../src/features/collaboration/activity-sentence";
import { feedItemId, oldestFirst } from "../src/features/collaboration/feed-model";
import { matchingGroups } from "../src/features/tasks/description/insert-items";

const i18n = setupI18n({ locale: "en", messages: { en: {} } });

function entry(action: string, changes: Record<string, [unknown, unknown]> = {}): ActivityEntry {
  return {
    id: "e1",
    at: "2026-12-23T00:00:00Z",
    actor: { id: "u1", name: "Ayu" },
    action,
    entity: { type: "task", id: "t1", name: "Task" },
    fields: Object.keys(changes),
    changes: Object.entries(changes).map(([field, [before, after]]) => ({
      field,
      before,
      after,
      before_name: null,
      after_name: null,
    })),
    checkin: null,
  } as unknown as ActivityEntry;
}

const sentence = (e: ActivityEntry) =>
  activitySentence(i18n, e, ({ before, after }) => ({
    before: String(before ?? "None"),
    after: String(after ?? "None"),
  }));

describe("activity sentence", () => {
  test("a move is one complete sentence", () => {
    expect(
      sentence(
        entry("task.review_decision", { status: ["review", "done"], completed: [false, true] }),
      ),
    ).toEqual({ text: "moved the task from review to done", complete: true });
  });

  test("single changes read as set, removed or changed", () => {
    expect(sentence(entry("task.update", { due_date: [null, "Oct 1"] })).text).toBe(
      "set due date to Oct 1",
    );
    expect(sentence(entry("task.update", { due_date: ["Oct 1", null] })).text).toBe(
      "removed due date Oct 1",
    );
    expect(sentence(entry("task.update", { priority: ["low", "high"] })).text).toBe(
      "changed priority from low to high",
    );
  });

  test("one PIC replaced is one change, more PICs keep the details", () => {
    const one = entry("task.update", { assignee_id: ["a", "b"], assignee_ids: [["a"], ["b"]] });
    expect(sentence(one)).toEqual({ text: "changed PIC from a to b", complete: true });
    const more = entry("task.update", {
      assignee_id: ["a", "b"],
      assignee_ids: [["a"], ["b", "c"]],
    });
    expect(sentence(more)).toEqual({ text: "changed PIC", complete: false });
  });

  test("several fields list their names and keep the details", () => {
    expect(
      sentence(entry("task.update", { priority: ["low", "high"], due_date: [null, "Oct 1"] })),
    ).toEqual({ text: "changed priority, due date", complete: false });
  });

  test("review decisions name the outcome", () => {
    expect(sentence(entry("review.decide", { decision: [null, "request_revision"] })).text).toBe(
      "requested a revision",
    );
  });
});

describe("feed order", () => {
  const activity = (id: string, action: string): TaskFeedItem =>
    ({
      kind: "activity",
      at: id,
      count: 1,
      comment: null,
      activity: { ...entry(action), id },
    }) as TaskFeedItem;
  const comment = (id: string): TaskFeedItem =>
    ({ kind: "comment", at: id, count: 1, comment: { id }, activity: null }) as TaskFeedItem;

  test("oldest first, and equal neighbours across pages become one", () => {
    const items = oldestFirst([
      activity("5", "task.update"),
      activity("4", "task.update"),
      comment("3"),
      activity("2", "task.update"),
      activity("1", "task.create"),
    ]);
    expect(items.map((i) => [feedItemId(i), i.count])).toEqual([
      ["1", 1],
      ["2", 1],
      ["3", 1],
      ["5", 2],
    ]);
  });
});

describe("insert menu", () => {
  const ids = (query: string) =>
    matchingGroups(query, (message) => i18n._(message)).flatMap((g) => g.items.map((i) => i.id));

  test("matches from the start of a word", () => {
    expect(ids("tip")).toEqual(["callout-tip"]);
    expect(ids("kutip")).toEqual(["quote"]);
    expect(ids("numbered l")).toEqual(["ordered-list"]);
    expect(ids("zzz")).toEqual([]);
  });
});
