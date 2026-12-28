import { describe, expect, test } from "bun:test";

import type { ActivityChange } from "../src/api/generated/model/activityChange";
import type { ActivityEntry } from "../src/api/generated/model/activityEntry";
import { groupEntries } from "../src/features/audit/activity-groups";

const change = (field: string, before: unknown, after: unknown, names?: [string, string]) =>
  ({
    field,
    before,
    after,
    before_name: names?.[0] ?? null,
    after_name: names?.[1] ?? null,
  }) as ActivityChange;

const entry = (id: string, changes: ActivityChange[], actor = "manager") =>
  ({
    id,
    at: "2026-12-26T04:00:00Z",
    actor: { id: actor, name: actor },
    action: "task.update",
    entity: { type: "task", id: "t1", name: "Task" },
    fields: changes.map((c) => c.field),
    changes,
    checkin: null,
  }) as unknown as ActivityEntry;

describe("groupEntries", () => {
  test("a reassignment followed by a new due date shows both, from the first to the last value", () => {
    const [group, ...rest] = groupEntries([
      entry("3", [change("due_date", null, "2027-01-02")]),
      entry("2", [change("due_date", "2025-12-31", null)]),
      entry("1", [change("assignee_id", "s", "v", ["Dev Staff", "Dev Supervisor"])]),
    ]);
    expect(rest).toEqual([]);
    expect(group?.count).toBe(3);
    expect(group?.first.id).toBe("3");
    expect(group?.all.fields).toEqual(["due_date", "assignee_id"]);
    expect(group?.all.changes).toMatchObject([
      { field: "due_date", before: "2025-12-31", after: "2027-01-02" },
      { field: "assignee_id", before_name: "Dev Staff", after_name: "Dev Supervisor" },
    ]);
  });

  test("changes by different people stay apart", () => {
    const groups = groupEntries([
      entry("2", [change("priority", "normal", "high")], "manager"),
      entry("1", [change("priority", "low", "normal")], "staff"),
    ]);
    expect(groups.map((g) => g.count)).toEqual([1, 1]);
  });

  test("an entry with a written reason is never folded away", () => {
    const groups = groupEntries([
      entry("2", [change("status_reason", null, "waiting for parts")]),
      entry("1", [change("status_reason", null, "no budget")]),
    ]);
    expect(groups.map((g) => g.count)).toEqual([1, 1]);
  });
});
