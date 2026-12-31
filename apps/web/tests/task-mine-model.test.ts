import { describe, expect, test } from "bun:test";

import type { MyTaskGroupName } from "../src/api/generated/model/myTaskGroupName";
import type { Task } from "../src/api/generated/model/task";
import {
  groupOfTask,
  isSameSpot,
  mineGroups,
  mineKey,
  mineParams,
  spotAtIndex,
  spotOf,
  stepNeedsMore,
  stepSpot,
  withKeptRows,
  withNextPage,
  withSavedPlace,
  withTaskPlaced,
  type MineTasks,
} from "../src/features/tasks/mine/mine-model";
import { getListTasksQueryKey } from "../src/api/generated/endpoints/tasks/tasks";

const task = (id: string, group?: MyTaskGroupName) =>
  ({ id, title: id, ...(group ? { my_place: { group, version: 1 } } : {}) }) as unknown as Task;

function lists(
  groups: Partial<Record<MyTaskGroupName, string>>,
  more: Partial<Record<MyTaskGroupName, string>> = {},
): MineTasks {
  return {
    pages: mineGroups.map((group) => {
      const items = [...(groups[group] ?? "")].map((id) => task(id, group));
      return {
        group,
        items,
        total: items.length + (more[group] ? 5 : 0),
        next_cursor: more[group] ?? null,
      };
    }),
  };
}

const shown = (data: MineTasks | undefined) =>
  data?.pages.map((page) => page.items.map((item) => item.id).join("")).join("|");
const totals = (data: MineTasks | undefined) => data?.pages.map((page) => page.total);

describe("personal groups", () => {
  const data = lists({ new: "abc", next_week: "d" });

  test("live under the key of the task lists, so their refreshes reach them", () => {
    const params = mineParams("division", {} as never);
    expect(mineKey(params).slice(0, -1)).toEqual([...getListTasksQueryKey(params)]);
    expect(params.division_id).toBe("division");
  });

  test("a drop between two rows is saved relative to its neighbours", () => {
    expect(spotAtIndex(data, "c", "new", 1).placement).toMatchObject({
      after_id: "a",
      before_id: "b",
    });
    expect(shown(withTaskPlaced(data, task("c"), spotAtIndex(data, "c", "new", 1)))).toBe(
      "acb||d|",
    );
  });

  test("a move to an empty group keeps every total right", () => {
    const moved = withTaskPlaced(data, task("a"), spotAtIndex(data, "a", "today", 0));
    expect(shown(moved)).toBe("bc|a|d|");
    expect(totals(moved)).toEqual([2, 1, 1, 0]);
    expect(shown(data)).toBe("abc||d|");
  });

  test("putting a task back restores the list", () => {
    const from = spotOf(data, "b");
    const moved = withTaskPlaced(data, task("b"), spotAtIndex(data, "b", "later", 0));
    expect(from && shown(withTaskPlaced(moved, task("b"), from))).toBe("abc||d|");
  });

  test("a step moves within the group, then into the neighbouring group", () => {
    const step = (from: MineTasks, id: string, by: 1 | -1) => {
      const to = stepSpot(from, id, by);
      return to ? shown(withTaskPlaced(from, task(id), to)) : null;
    };
    expect(step(data, "a", 1)).toBe("bac||d|");
    expect(step(data, "c", 1)).toBe("ab|c|d|");
    expect(step(data, "d", -1)).toBe("abc|d||");
    expect(step(data, "a", -1)).toBeNull();
    expect(step(lists({ later: "z" }), "z", 1)).toBeNull();
  });

  test("a step down waits while more rows of the group are not loaded", () => {
    expect(stepSpot(lists({ new: "ab" }, { new: "next" }), "b", 1)).toBeNull();
  });

  test("the place a task already has is not a move", () => {
    expect(isSameSpot(data, "b", spotAtIndex(data, "b", "new", 1))).toBe(true);
    expect(isSameSpot(data, "b", spotAtIndex(data, "b", "new", 0))).toBe(false);
    expect(isSameSpot(data, "d", spotAtIndex(data, "d", "new", 0))).toBe(false);
  });

  test("a task sent to the end of a partly loaded group counts there and is not shown", () => {
    const partly = lists({ new: "a", later: "xy" }, { later: "next" });
    const end = { group: "later" as const, placement: { after_id: null, before_id: null } };
    const moved = withTaskPlaced(partly, task("a"), end);
    expect(shown(moved)).toBe("|||xy");
    expect(totals(moved)).toEqual([0, 0, 0, 8]);
  });

  test("the next page skips tasks already shown and ignores an old cursor", () => {
    const partly = lists({ new: "ab", today: "c" }, { new: "next" });
    const next = {
      group: "new" as const,
      items: [task("c"), task("e")],
      total: 3,
      next_cursor: null,
    };
    expect(shown(withNextPage(partly, "next", next))).toBe("abe|c||");
    expect(shown(withNextPage(partly, "old", next))).toBe("ab|c||");
  });

  test("a saved place replaces only the version of that task", () => {
    const saved = withSavedPlace(data, "a", { group: "new", version: 4 });
    expect(saved && groupOfTask(saved, "a")?.items.map((item) => item.my_place?.version)).toEqual([
      4, 1, 1,
    ]);
    expect(withSavedPlace(data, "gone", { group: "new", version: 4 })).toBe(data);
  });
});

describe("the last loaded row of a group with more pages", () => {
  const data = lists({ new: "ab", today: "c" }, { new: "more" });

  test("asks for the next page before it moves down", () => {
    expect(stepNeedsMore(data, "b", 1)).toBe(true);
    expect(stepNeedsMore(data, "a", 1)).toBe(false);
    expect(stepNeedsMore(data, "b", -1)).toBe(false);
    expect(stepNeedsMore(data, "c", 1)).toBe(false);
  });
});

describe("a refresh after a change to some tasks", () => {
  const groupOf = (ids: string, total: number, next_cursor: string | null) => ({
    group: "new" as const,
    items: [...ids].map((id) => task(id, "new")),
    total,
    next_cursor,
  });
  const first = groupOf("ab", 9, "after-b");
  const before = groupOf("abcd", 9, "after-d");
  const idsOf = (page: ReturnType<typeof withKeptRows>) =>
    page?.items.map((item) => item.id).join("");

  test("keeps the further rows when none of them changed", () => {
    const kept = withKeptRows(first, before, new Set(["a", "x"]));
    expect(idsOf(kept)).toBe("abcd");
    expect(kept?.items[0]).toBe(first.items[0]!);
    expect(kept?.next_cursor).toBe("after-d");
  });

  test("reads them again when a further row, the total or the order changed", () => {
    expect(withKeptRows(first, before, new Set(["d"]))).toBeNull();
    expect(withKeptRows({ ...first, total: 8 }, before, new Set(["x"]))).toBeNull();
    expect(withKeptRows(groupOf("ac", 9, "after-c"), before, new Set(["x"]))).toBeNull();
    expect(withKeptRows(first, before, null)).toBeNull();
  });

  test("needs nothing more when only the first page was shown", () => {
    expect(withKeptRows(first, groupOf("ab", 7, "old"), null)).toBe(first);
    expect(withKeptRows(first, undefined, null)).toBe(first);
  });
});
