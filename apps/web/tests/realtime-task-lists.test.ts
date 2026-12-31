import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Task } from "../src/api/generated/model/task";
import { reloadTaskLists } from "../src/app/realtime/reload-task-lists";
import { mayHoldNow, mayReceive } from "../src/app/realtime/task-lists";

const id = "0193b5e2-7c1a-7d2e-9f00-1a2b3c4d5e6f";
const division = "0193b5e2-7c1a-7d2e-9f00-00000000000d";
const TASKS = "/api/v1/tasks";
const statuses = ["backlog", "todo", "in_progress", "review", "blocked", "done"] as const;

const taskWith = (change: Partial<Task> = {}) =>
  ({
    id,
    division_id: division,
    project_id: null,
    kpi_id: null,
    parent_task_id: null,
    board_column_id: null,
    archived_at: null,
    start_date: null,
    due_date: null,
    status: "todo",
    assignees: [],
    labels: [],
    ...change,
  }) as unknown as Task;

const lane = (status: string, divisionId = division) =>
  [TASKS, { division_id: divisionId, status: [status], sort: "board" }, "board"] as const;

const realFetch = globalThis.fetch;
let client: QueryClient;
let server: Task[];
let requests: string[];
let detailStatus: number;
let stops: (() => void)[];

function openLane(key: ReturnType<typeof lane>) {
  const [, params] = key;
  const observer = new QueryObserver(client, {
    queryKey: key,
    queryFn: () => {
      requests.push(params.status.join());
      const items = server.filter(
        (task) => task.division_id === params.division_id && params.status.includes(task.status),
      );
      return Promise.resolve({ pages: [{ items, next_cursor: null }], pageParams: [undefined] });
    },
  });
  stops.push(observer.subscribe(() => undefined));
}

async function openBoard(divisionId = division) {
  for (const status of statuses) openLane(lane(status, divisionId));
  await Bun.sleep(5);
  requests = [];
}

const move = (change: Partial<Task>) => {
  server = [taskWith(change)];
};

const reload = (postpone = () => false) => reloadTaskLists(client, new Set([id]), postpone);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  server = [taskWith()];
  requests = [];
  stops = [];
  detailStatus = 200;
  globalThis.fetch = (() => {
    requests.push("detail");
    const status = server.length === 0 ? 404 : detailStatus;
    const body = status === 200 ? server[0] : { status, code: "not_found", title: "x" };
    return Promise.resolve(Response.json(body, { status }));
  }) as unknown as typeof fetch;
});

afterEach(() => {
  for (const stop of stops) stop();
  client.clear();
  globalThis.fetch = realFetch;
});

describe("reloadTaskLists on a board of six lanes", () => {
  test("a task edited in place reloads its own lane only", async () => {
    await openBoard();
    move({ title: "New title" });
    await reload();
    expect(requests).toEqual(["todo"]);
  });

  test("a moved task reloads the lane it left and the lane it entered", async () => {
    await openBoard();
    move({ status: "review" });
    await reload();
    expect(requests).toEqual(["todo", "detail", "review"]);
    const shown = client.getQueryData<{ pages: { items: Task[] }[] }>(lane("review"));
    expect(shown?.pages[0]?.items.map((task) => task.id)).toEqual([id]);
  });

  test("a new task reloads the lane that receives it", async () => {
    server = [];
    await openBoard();
    move({ status: "backlog" });
    await reload();
    expect(requests).toEqual(["detail", "backlog"]);
  });

  test("a task of another division reloads no lane", async () => {
    await openBoard("0193b5e2-7c1a-7d2e-9f00-0000000000ff");
    await reload();
    expect(requests).toEqual(["detail"]);
  });

  test("a deleted task reloads the lane it left", async () => {
    await openBoard();
    server = [];
    await reload();
    expect(requests).toEqual(["todo", "detail"]);
  });

  test("when the task cannot be read, every lane is reloaded", async () => {
    await openBoard();
    move({ status: "review" });
    detailStatus = 503;
    await reload();
    expect(requests.filter((request) => request !== "detail").toSorted()).toEqual(
      [...statuses].toSorted(),
    );
  });

  test("many changed tasks reload the lanes instead of reading each task", async () => {
    server = [];
    await openBoard();
    const many = new Set(Array.from({ length: 9 }, (_, n) => id.slice(0, -1) + n));
    await reloadTaskLists(client, many, () => false);
    expect(requests.toSorted()).toEqual([...statuses].toSorted());
  });

  test("a card being dragged stops the second half", async () => {
    await openBoard();
    move({ status: "review" });
    await reload(() => true);
    expect(requests).toEqual(["todo"]);
  });

  test("one open list is reloaded without reading the task", async () => {
    openLane(lane("review"));
    await Bun.sleep(5);
    requests = [];
    await reload();
    expect(requests).toEqual(["review"]);
  });

  test("lists that are not on screen are only marked stale", async () => {
    await openBoard();
    const key = [TASKS, { division_id: division, sort: "due" }, "task-list"];
    client.setQueryData(key, { pages: [], pageParams: [] });
    await reload();
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    expect(requests).toEqual(["todo"]);
  });
});

describe("mayReceive", () => {
  const list = (params: object, kind = "task-list") => [TASKS, params, kind];
  const receives = (params: object, change: Partial<Task> = {}, kind?: string) =>
    mayReceive(list(params, kind), taskWith(change), "me");
  const pics = [{ id: "me" }] as unknown as Task["assignees"];

  test("follows each filter that can be read from the task", () => {
    const cases: [object, Partial<Task>, Partial<Task>][] = [
      [{ project_id: "p" }, { project_id: "p" }, { project_id: "q" }],
      [{ kpi_id: "k" }, { kpi_id: "k" }, {}],
      [{ parent_id: "a" }, { parent_task_id: "a" }, {}],
      [{ sort: "board" }, {}, { parent_task_id: "a" }],
      [{ no_project: true }, {}, { project_id: "p" }],
      [{ open: true }, {}, { status: "done" }],
      [{ archived: false }, {}, { archived_at: "2027-01-01" }],
      [{ archived: true }, { archived_at: "2027-01-01" }, {}],
      [{ status: ["review"] }, { status: "review" }, {}],
      [{ board_column_id: "c" }, { board_column_id: "c" }, { board_column_id: "d" }],
      [{ assignee_id: "me" }, { assignees: pics }, {}],
      [{ unassigned: true }, {}, { assignees: pics }],
      [{ label_id: "l" }, { labels: [{ id: "l" }] as unknown as Task["labels"] }, {}],
      [
        { range_from: "2027-01-01", range_to: "2027-01-31" },
        { start_date: "2026-12-20", due_date: "2027-01-02" },
        { due_date: "2027-02-01" },
      ],
    ];
    for (const [params, inside, outside] of cases) {
      expect([params, receives(params, inside)]).toEqual([params, true]);
      expect([params, receives(params, outside)]).toEqual([params, false]);
    }
  });

  test("reloads when only the server can tell", () => {
    for (const params of [{ q: "ab" }, { due: "today" }, { followed: true }, { overdue: true }]) {
      expect(receives(params)).toBe(true);
    }
    expect(receives({ board_column_id: "c" }, { board_column_id: null })).toBe(true);
  });

  test("the personal list takes open tasks of the viewer only", () => {
    expect(receives({}, { assignees: pics }, "my-groups")).toBe(true);
    expect(receives({}, {}, "my-groups")).toBe(false);
    expect(receives({}, { assignees: pics, status: "done" }, "my-groups")).toBe(false);
  });
});

describe("mayHoldNow", () => {
  const ids = new Set([id]);
  const holds = (data: unknown, kind = "board") => mayHoldNow([TASKS, {}, kind], data, ids);

  test("finds the task and its sub-tasks in pages and plain lists", () => {
    const child = taskWith({ id: "child", parent: { id } as unknown as Task["parent"] });
    expect(holds({ pages: [{ items: [] }, { items: [taskWith()] }] })).toBe(true);
    expect(holds({ items: [child] })).toBe(true);
    expect(holds({ items: [taskWith({ id: "other" })] })).toBe(false);
  });

  test("lists that show totals of tasks not yet loaded are always reloaded", () => {
    expect(holds({ items: [] }, "timeline")).toBe(true);
    expect(holds({ pages: [{ items: [], next_cursor: "c" }] }, "my-groups")).toBe(true);
    expect(holds({ pages: [{ items: [], next_cursor: null }] }, "my-groups")).toBe(false);
    expect(holds(undefined)).toBe(true);
  });
});
