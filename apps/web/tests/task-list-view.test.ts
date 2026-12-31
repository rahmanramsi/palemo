import { describe, expect, test } from "bun:test";

import type { Task } from "../src/api/generated/model/task";
import { recallTaskList, rememberTaskList } from "../src/features/tasks/team/task-list-memory";
import {
  dueGroupOf,
  dueGroups,
  groupByDue,
  openListParams,
} from "../src/features/tasks/team/task-list-model";
import {
  modeToRestore,
  noteShownMode,
  switchedModeSearch,
} from "../src/features/tasks/team/task-view-mode";

const task = (id: string, due: string | null) => ({ id, due_date: due }) as unknown as Task;
const state = (key: string, back?: true) =>
  ({ __TSR_key: key, ...(back ? { palemoReturn: back } : {}) }) as never;

describe("due groups", () => {
  const thursday = "2026-12-31";

  test("the week ends on Sunday", () => {
    expect(dueGroupOf("2026-12-30", thursday)).toBe("overdue");
    expect(dueGroupOf(thursday, thursday)).toBe("today");
    expect(dueGroupOf("2027-01-03", thursday)).toBe("week");
    expect(dueGroupOf("2027-01-04", thursday)).toBe("later");
    expect(dueGroupOf(null, thursday)).toBe("none");
    expect(dueGroupOf("2027-01-04", "2027-01-03")).toBe("later");
  });

  test("groups keep their order, skip empty ones and mark the count that may grow", () => {
    const tasks = [task("1", "2026-12-01"), task("2", "2027-02-01"), task("3", "2027-02-02")];
    const partial = groupByDue(tasks, thursday, false);
    expect(partial.map((group) => [group.id, group.count])).toEqual([
      ["overdue", "1"],
      ["later", "2+"],
    ]);
    expect(groupByDue(tasks, thursday, true).at(-1)!.count).toBe("2");
    expect(groupByDue([], thursday, false)).toEqual([]);
    expect(dueGroups.at(-1)).toBe("none");
  });

  test("the list asks for a bounded page of open work", () => {
    expect(openListParams("d1", {})).toMatchObject({
      division_id: "d1",
      open: true,
      sort: "due",
      limit: 50,
    });
  });
});

test("the list position comes back with its history entry or the back link only", () => {
  const position = { entry: "k1", top: 900, openedTask: "7", folded: { later: true } };
  rememberTaskList("a", position);
  expect(recallTaskList("a", state("k1"))).toEqual(position);
  expect(recallTaskList("a", state("k2", true))).toEqual(position);
  expect(recallTaskList("a", state("k2"))).toBeNull();
  expect(recallTaskList("b", state("k1"))).toBeNull();
});

test("a link without a view opens the last view, a board in history stays a board", () => {
  noteShownMode("board");
  expect(modeToRestore(undefined, state("e1"))).toBeNull();
  noteShownMode("list");
  expect(modeToRestore(undefined, state("e2"))).toBe("list");
  expect(modeToRestore(undefined, state("e1"))).toBeNull();
  expect(modeToRestore("board", state("e3"))).toBeNull();
  noteShownMode("calendar");
  expect(modeToRestore(undefined, state("e4"))).toBe("calendar");
});

test("only the calendar keeps its dates in the address", () => {
  const search = { q: "a", mode: "calendar", month: "2027-01", since: "2026-12-28", day: "x" };
  expect(switchedModeSearch("board", search)).toEqual({ q: "a", mode: "board" });
  expect(switchedModeSearch("calendar", search)).toEqual(search);
});
