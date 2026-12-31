import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, test } from "bun:test";

import type { Task } from "../src/api/generated/model/task";
import type { TaskDetail } from "../src/api/generated/model/taskDetail";
import { getListTasksQueryKey } from "../src/api/generated/endpoints/tasks/tasks";
import { claimNavigationFocus, takeNavigationFocus } from "../src/app/shell/navigation-focus";
import { removeFromTaskLists, showOnBoards } from "../src/features/tasks/board/board-cache";
import {
  currentCards,
  forgetCard,
  recallBoard,
  rememberBoard,
  type BoardPosition,
} from "../src/features/tasks/board/board-memory";
import { BOARD_SUFFIX, laneParams, standardLanes } from "../src/features/tasks/board/board-model";
import type { BoardPages } from "../src/features/tasks/board/board-pages";
import { findKnownTask } from "../src/features/tasks/known-task";
import { keepOpenedFrom, openedFromParent } from "../src/features/tasks/opened-from";

const task = (id: string, over: Partial<Task> = {}) =>
  ({
    id,
    key: `OPE-${id}`,
    title: `Task ${id}`,
    status: "todo",
    board_column_id: null,
    division_id: "d1",
    project_id: null,
    archived_at: null,
    assignees: [{ id: "u1", name: "Ayu" }],
    ...over,
  }) as unknown as Task;
const detail = (t: Task) => ({ ...t, reviews: [], reviewers: [] }) as unknown as TaskDetail;

const lanes = standardLanes(true);
const laneKey = (status: string, assignee?: string) => {
  const lane = lanes.find((l) => l.status === status)!;
  const scope = { division_id: "d1", ...(assignee ? { assignee_id: assignee } : {}) };
  return [...getListTasksQueryKey(laneParams(scope, lane)), BOARD_SUFFIX];
};

let client: QueryClient;
const put = (key: readonly unknown[], ...pages: Task[][]) =>
  client.setQueryData<BoardPages>(key, {
    pages: pages.map((items) => ({ items, next_cursor: null })),
    pageParams: pages.map(() => undefined),
  });
const ids = (key: readonly unknown[]) =>
  client.getQueryData<BoardPages>(key)!.pages.map((p) => p.items.map((t) => t.id));
const stale = (key: readonly unknown[]) => client.getQueryState(key)!.isInvalidated;

beforeEach(() => {
  client = new QueryClient();
});

describe("changes on the task page reach the cached boards", () => {
  test("a renamed task is replaced in place on its loaded page", () => {
    put(laneKey("todo"), [task("1")], [task("2"), task("3")]);
    showOnBoards(client, detail(task("2", { title: "New" })));
    expect(ids(laneKey("todo"))).toEqual([["1"], ["2", "3"]]);
    const shown = client.getQueryData<BoardPages>(laneKey("todo"))!.pages[1]!.items[0]!;
    expect(shown.title).toBe("New");
    expect(shown).not.toHaveProperty("reviews");
    expect(stale(laneKey("todo"))).toBe(true);
  });

  test("a moved task changes lanes on the same board only", () => {
    put(laneKey("todo"), [task("1"), task("2")]);
    put(laneKey("done"), [task("9", { status: "done" })]);
    put(laneKey("done", "u1"), []);
    showOnBoards(client, detail(task("1", { status: "done" })));
    expect(ids(laneKey("todo"))).toEqual([["2"]]);
    expect(ids(laneKey("done"))).toEqual([["1", "9"]]);
    expect(ids(laneKey("done", "u1"))).toEqual([[]]);
  });

  test("archived, reassigned and deleted tasks leave", () => {
    put(laneKey("done"), [task("1", { status: "done" })]);
    showOnBoards(client, detail(task("1", { status: "done", archived_at: "2026-12-23" })));
    expect(ids(laneKey("done"))).toEqual([[]]);
    put(laneKey("todo", "u1"), [task("1"), task("2")]);
    showOnBoards(client, detail(task("1", { assignees: [] })));
    expect(ids(laneKey("todo", "u1"))).toEqual([["2"]]);
    removeFromTaskLists(client, "2");
    expect(ids(laneKey("todo", "u1"))).toEqual([[]]);
  });

  test("a deleted task leaves every cached list, whatever its shape", () => {
    const listKey = [...getListTasksQueryKey({ division_id: "d1" }), "list"];
    const plainKey = getListTasksQueryKey({ project_id: "p1" });
    const rangeKey = [...getListTasksQueryKey({ division_id: "d1" }), "calendar"];
    put(listKey, [task("1")], [task("2"), task("3")]);
    client.setQueryData(plainKey, { items: [task("2"), task("3")], next_cursor: null });
    client.setQueryData(rangeKey, { chunk: 4, items: [task("2")], next_cursor: null, pages: 1 });
    removeFromTaskLists(client, "2");
    expect(ids(listKey)).toEqual([["1"], ["3"]]);
    expect(client.getQueryData<{ items: Task[] }>(plainKey)!.items.map((t) => t.id)).toEqual(["3"]);
    expect(client.getQueryData<unknown>(rangeKey)).toMatchObject({ chunk: 4, items: [], pages: 1 });
  });

  test("opening an unchanged task leaves the board untouched", () => {
    put(laneKey("todo"), [task("1")]);
    const before = client.getQueryData(laneKey("todo"));
    showOnBoards(client, detail(task("1")));
    expect(client.getQueryData(laneKey("todo"))).toBe(before);
    expect(stale(laneKey("todo"))).toBe(false);
  });
});

describe("board position", () => {
  const position = (over: Partial<BoardPosition> = {}): BoardPosition => ({
    entry: "k1",
    left: 300,
    pageTop: 0,
    columnTops: { todo: 700 },
    openedCard: "1",
    added: { todo: [task("7"), task("8")] },
    ...over,
  });
  const state = (key: string, back?: true) =>
    ({ __TSR_key: key, ...(back ? { palemoReturn: back } : {}) }) as never;

  test("comes back for the same history entry or the back link, not for a fresh visit", () => {
    rememberBoard("b", position());
    expect(recallBoard("b", state("k1"))?.left).toBe(300);
    expect(recallBoard("b", state("k2", true))?.left).toBe(300);
    expect(recallBoard("b", state("k2"))).toBeNull();
    expect(recallBoard("other", state("k1"))).toBeNull();
  });

  test("quick cards that were deleted, moved or renamed are not shown as they were", () => {
    rememberBoard("b", position());
    forgetCard("8");
    const added = recallBoard("b", state("k1"))!.added;
    expect(added["todo"]!.map((t) => t.id)).toEqual(["7"]);
    expect(currentCards(added, () => task("7", { title: "New" }))["todo"]![0]!.title).toBe("New");
    expect(currentCards(added, () => task("7", { status: "done" }))["todo"]).toEqual([]);
  });

  test("the focus target is used once and can be released", () => {
    const card = {} as HTMLElement;
    claimNavigationFocus(() => card);
    expect(takeNavigationFocus()).toBe(card);
    expect(takeNavigationFocus()).toBeNull();
    claimNavigationFocus(() => card)();
    expect(takeNavigationFocus()).toBeNull();
  });
});

test("a sub-task remembers its parent and the board behind it", () => {
  const from = { href: "/tasks?view=assigned", entry: 2 };
  const state = openedFromParent({ id: "p", key: "OPE-1" })({
    __TSR_index: 3,
    palemoOpenedFrom: from,
  } as never);
  expect(state).toEqual({
    palemoOpenedFrom: from,
    palemoParent: { entry: 3, id: "p", key: "OPE-1" },
  } as never);
  expect(keepOpenedFrom(state)).toEqual({ palemoOpenedFrom: from } as never);
});

test("the card's number and title are known before the task loads", () => {
  put(laneKey("todo"), [task("1")]);
  expect(findKnownTask(client, "1")?.title).toBe("Task 1");
  expect(findKnownTask(client, "ope-1")?.key).toBe("OPE-1");
  expect(findKnownTask(client, "2")).toBeUndefined();
});
