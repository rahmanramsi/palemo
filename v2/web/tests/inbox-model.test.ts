import { describe, expect, test } from "bun:test";

import type { NotificationGroup } from "../src/api/generated/model/notificationGroup";
import type { NotificationGroupList } from "../src/api/generated/model/notificationGroupList";
import {
  defaultInboxTab,
  inboxCacheUpdate,
  inboxMenuActions,
  inboxTabs,
  inboxRowTime,
  inboxTabKey,
  listStateOf,
  notificationStateOf,
  parseInboxTab,
  rowAfterRemoval,
  snoozeToRestore,
  unfollowChoice,
  withLatestUnread,
  withoutSubjects,
  withSubjectsRead,
} from "../src/features/collaboration/inbox-model";

const group = (id: string, unread: number, latestRead: boolean): NotificationGroup => ({
  subject_type: "task",
  subject_id: id,
  task: null,
  kpi: null,
  division: null,
  latest: {
    id: `n-${id}`,
    kind: "comment_added",
    actor: null,
    comment_id: null,
    task_status: null,
    digest: null,
    created_at: "2026-12-01T00:00:00Z",
    read: latestRead,
  },
  unread_count: unread,
  total_count: 3,
  received_at: "2026-12-01T00:00:00Z",
  archived_at: null,
  returned_from_snooze_at: null,
  snoozed_updates: null,
});

const page = (items: NotificationGroup[]): NotificationGroupList => ({
  items,
  next_cursor: null,
  prev_cursor: null,
});

describe("inbox tab memory", () => {
  test("key is per user per division", () => {
    expect(inboxTabKey("u1", "d1")).toBe("palemo-inbox-tab:u1:d1");
    expect(inboxTabKey("u1", "d2")).not.toBe(inboxTabKey("u1", "d1"));
    expect(inboxTabKey("u2", "d1")).not.toBe(inboxTabKey("u1", "d1"));
  });

  test("parses stored tab and falls back to the inbox", () => {
    expect(defaultInboxTab).toBe("active");
    expect(parseInboxTab("archived")).toBe("archived");
    expect(parseInboxTab("active")).toBe("active");
    expect(parseInboxTab(null)).toBe("active");
    expect(parseInboxTab("snoozed")).toBe("snoozed");
    expect(parseInboxTab("later")).toBe("active");
    expect(parseInboxTab("")).toBe("active");
  });
});

const task = { unread: true, isTask: true, hasNotifications: true };
const readTask = { ...task, unread: false };
const digest = { ...task, isTask: false };
const reminder = { unread: false, isTask: true, hasNotifications: false };

describe("tabs", () => {
  test("order is inbox, snoozed, archived", () => {
    expect(inboxTabs).toEqual(["active", "snoozed", "archived"]);
  });

  test("the snoozed tab reads no notification state of its own", () => {
    expect(notificationStateOf("active")).toBe("active");
    expect(notificationStateOf("archived")).toBe("archived");
    expect(notificationStateOf("snoozed")).toBe("active");
  });
});

describe("row actions", () => {
  test("inbox tab toggles read, snoozes and unfollows tasks, and archives", () => {
    expect(inboxMenuActions("active", task)).toEqual([
      "read",
      "snooze",
      "archive",
      "unfollow_archive",
    ]);
    expect(inboxMenuActions("active", readTask)).toEqual([
      "unread",
      "snooze",
      "archive",
      "unfollow_archive",
    ]);
    expect(inboxMenuActions("active", digest)).toEqual(["read", "archive"]);
  });

  test("snoozed tab changes the time, returns and cancels", () => {
    expect(inboxMenuActions("snoozed", task)).toEqual([
      "read",
      "reschedule",
      "return",
      "cancel_snooze",
      "archive",
      "unfollow_archive",
    ]);
    expect(inboxMenuActions("snoozed", reminder)).toEqual([
      "reschedule",
      "return",
      "cancel_snooze",
      "archive",
      "unfollow_archive",
    ]);
  });

  test("archived tab restores the row", () => {
    expect(inboxMenuActions("archived", readTask)).toEqual(["unread", "unarchive"]);
  });
});

describe("inbox rows", () => {
  test("archived rows show the archived time", () => {
    const group = { received_at: "2026-12-01T08:00:00Z", archived_at: "2026-12-05T08:00:00Z" };
    expect(inboxRowTime("archived", group)).toBe("2026-12-05T08:00:00Z");
    expect(inboxRowTime("active", group)).toBe("2026-12-01T08:00:00Z");
    expect(inboxRowTime("archived", { ...group, archived_at: null })).toBe("2026-12-01T08:00:00Z");
  });

  test("focus moves to the next row, or to the list after the last row", () => {
    expect(rowAfterRemoval(["a", "b", "c"], "a")).toBe("b");
    expect(rowAfterRemoval(["a", "b", "c"], "b")).toBe("c");
    expect(rowAfterRemoval(["a", "b", "c"], "c")).toBeNull();
    expect(rowAfterRemoval(["a"], "a")).toBeNull();
    expect(rowAfterRemoval(["a"], "x")).toBeNull();
  });
});

describe("unfollow & archive availability", () => {
  const viewer = "viewer";
  const task = (pics: string[], subtasks: number, nextCursor: string | null = null) => ({
    assignees: pics.map((id, i) => ({ id, name: id, is_primary: i === 0 })),
    subtasks: Array.from({ length: subtasks }) as never[],
    subtasks_next_cursor: nextCursor,
  });

  test("waits for the task", () => {
    expect(unfollowChoice(undefined, false, viewer)).toBe("pending");
  });

  test("hidden for a PIC, an unreadable task or no session", () => {
    expect(unfollowChoice(task(["other", viewer], 0), false, viewer)).toBe("hidden");
    expect(unfollowChoice(undefined, true, viewer)).toBe("hidden");
    expect(unfollowChoice(task([], 0), false, undefined)).toBe("hidden");
  });

  test("asks about sub-tasks only when the task has them", () => {
    expect(unfollowChoice(task(["other"], 0), false, viewer)).toBe("task_only");
    expect(unfollowChoice(task([], 2), false, viewer)).toBe("ask_subtasks");
    expect(unfollowChoice(task([], 0, "cursor"), false, viewer)).toBe("ask_subtasks");
  });
});

describe("optimistic cache", () => {
  const ids = new Set(["a"]);

  test("list state comes from the query params", () => {
    expect(listStateOf(["/api/v1/me/notifications", { division_id: "d" }])).toBe("active");
    expect(
      listStateOf([
        "/api/v1/me/notifications",
        { division_id: "d", state: "archived" },
        "infinite",
      ]),
    ).toBe("archived");
    expect(listStateOf(["/api/v1/me/notifications"])).toBeNull();
  });

  test("read clears every unread of the subject", () => {
    const next = withSubjectsRead(page([group("a", 2, false), group("b", 1, false)]), ids);
    expect(next && "items" in next ? next.items.map((g) => g.unread_count) : null).toEqual([0, 1]);
    expect(next && "items" in next ? next.items[0]?.latest.read : null).toBe(true);
  });

  test("read clears the returned-from-snooze marker", () => {
    const returned = {
      ...group("a", 1, false),
      returned_from_snooze_at: "2026-12-01T00:00:00Z",
      snoozed_updates: 2,
    };
    const next = withSubjectsRead(page([returned]), ids);
    const item = next && "items" in next ? next.items[0] : null;
    expect(item?.returned_from_snooze_at).toBeNull();
    expect(item?.snoozed_updates).toBeNull();
  });

  test("unread changes only the latest notification", () => {
    const fromRead = withLatestUnread(page([group("a", 0, true)]), ids);
    expect(fromRead && "items" in fromRead ? fromRead.items[0]?.unread_count : null).toBe(1);
    expect(fromRead && "items" in fromRead ? fromRead.items[0]?.latest.read : null).toBe(false);
    const already = withLatestUnread(page([group("a", 2, false)]), ids);
    expect(already && "items" in already ? already.items[0]?.unread_count : null).toBe(2);
  });

  test("removal works on infinite pages", () => {
    const data = {
      pages: [page([group("a", 0, true), group("b", 0, true)]), page([group("c", 1, false)])],
      pageParams: [undefined, "x"],
    };
    const next = withoutSubjects(data, new Set(["a", "c"]));
    expect(
      next && "pages" in next ? next.pages.map((p) => p.items.map((g) => g.subject_id)) : null,
    ).toEqual([["b"], []]);
    expect(next && "pages" in next ? next.pageParams : null).toEqual([undefined, "x"]);
  });

  test("empty cache stays empty", () => {
    expect(withoutSubjects(undefined, ids)).toBeUndefined();
  });

  test("archive drops the row from active lists only; unarchive from archived only", () => {
    const data = page([group("a", 0, true), group("b", 0, true)]);
    const ids2 = (d: ReturnType<typeof withoutSubjects>) =>
      d && "items" in d ? d.items.map((g) => g.subject_id) : null;
    expect(ids2(inboxCacheUpdate("archive", ids)(data, "active"))).toEqual(["b"]);
    expect(ids2(inboxCacheUpdate("archive", ids)(data, "archived"))).toEqual(["a", "b"]);
    expect(ids2(inboxCacheUpdate("unarchive", ids)(data, "archived"))).toEqual(["b"]);
    expect(ids2(inboxCacheUpdate("unarchive", ids)(data, "active"))).toEqual(["a", "b"]);
  });
});

describe("snooze restore after undo", () => {
  const now = Date.parse("2026-12-17T10:00:00Z");
  test("a future return time is restored", () => {
    expect(snoozeToRestore("2026-12-17T12:00:00+07:00", now)).toBeNull();
    expect(snoozeToRestore("2026-12-18T09:00:00+07:00", now)).toBe("2026-12-18T09:00:00+07:00");
  });
  test("no snooze or a passed time restores nothing", () => {
    expect(snoozeToRestore(undefined, now)).toBeNull();
    expect(snoozeToRestore("2026-12-17T09:59:00Z", now)).toBeNull();
  });
});
