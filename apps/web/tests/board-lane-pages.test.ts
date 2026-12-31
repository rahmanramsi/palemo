import { afterEach, beforeEach, expect, test } from "bun:test";

import { boardColumns, type BoardLane } from "../src/features/tasks/board/board-model";
import { firstLanePage } from "../src/features/tasks/board/lane-pages";

const division = "0193b5e2-7c1a-7d2e-9f00-00000000000d";
const scope = { division_id: division };
const realFetch = globalThis.fetch;
const lanes: BoardLane[] = boardColumns.map((status) => ({
  key: status,
  status,
  columnId: null,
  name: null,
}));
const live = () => new AbortController().signal;

let urls: URL[];
let signals: (AbortSignal | null | undefined)[];
let boardStatus: number;

beforeEach(() => {
  urls = [];
  signals = [];
  boardStatus = 200;
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    const asked = new URL(url, "http://palemo.test");
    urls.push(asked);
    signals.push(init?.signal);
    if (!asked.pathname.endsWith("/board")) {
      const lane = asked.searchParams.get("status") ?? asked.searchParams.get("board_column_id");
      return Promise.resolve(
        Response.json({ items: [{ id: `alone ${lane}` }], next_cursor: null, prev_cursor: null }),
      );
    }
    if (boardStatus !== 200) {
      return Promise.resolve(
        Response.json({ status: boardStatus, code: "x", title: "x" }, { status: boardStatus }),
      );
    }
    const columns = asked.searchParams.getAll("board_column_id");
    const statuses = asked.searchParams.getAll("status");
    return Promise.resolve(
      Response.json({
        lanes: [
          ...statuses.map((status) => ({
            status,
            board_column_id: null,
            items: [{ id: status }],
            next_cursor: `next ${status}`,
          })),
          ...columns.map((id) => ({
            status: "todo",
            board_column_id: id,
            items: [{ id }],
            next_cursor: null,
          })),
        ],
      }),
    );
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const idsOf = async (pages: ReturnType<typeof firstLanePage>[]) =>
  (await Promise.all(pages)).map((page) => page.items[0]?.id);

test("lanes opened together are one request, and each lane gets its own page", async () => {
  const pages = lanes.map((lane) => firstLanePage(scope, lane, { q: "lap" }, live()));
  expect(await idsOf(pages)).toEqual([...boardColumns]);
  expect((await pages[1])?.next_cursor).toBe("next todo");
  expect(urls).toHaveLength(1);
  const asked = urls[0]?.searchParams;
  expect(asked?.getAll("status")).toEqual([...boardColumns]);
  expect(asked?.get("q")).toBe("lap");
  expect(asked?.get("open")).toBe("true");
});

test("one lane alone reads the task list", async () => {
  expect(await idsOf([firstLanePage(scope, lanes[1]!, {}, live())])).toEqual(["alone todo"]);
  expect(urls[0]?.pathname).toEndWith("/tasks");
});

test("boards with other filters are not mixed", async () => {
  await Promise.all(
    [{}, { q: "lap" }].flatMap((filters) =>
      lanes.map((lane) => firstLanePage(scope, lane, filters, live())),
    ),
  );
  expect(urls.map((url) => url.searchParams.get("q"))).toEqual([null, "lap"]);
});

test("a removed column does not break the other columns", async () => {
  boardStatus = 422;
  const columns: BoardLane[] = ["a", "b"].map((id) => ({
    key: id,
    status: "todo",
    columnId: id,
    name: id,
  }));
  const project = { ...scope, project_id: division };
  expect(await idsOf(columns.map((lane) => firstLanePage(project, lane, {}, live())))).toEqual([
    "alone a",
    "alone b",
  ]);
});

test("a failed board fails every lane", async () => {
  boardStatus = 503;
  const pages = lanes.map((lane) => firstLanePage(scope, lane, {}, live()));
  const results = await Promise.allSettled(pages);
  expect(results.every(({ status }) => status === "rejected")).toBe(true);
  expect(urls).toHaveLength(1);
});

test("the request stops only when no lane waits for it", async () => {
  const [first, second] = [new AbortController(), new AbortController()];
  const pages = [
    firstLanePage(scope, lanes[0]!, {}, first.signal),
    firstLanePage(scope, lanes[1]!, {}, second.signal),
  ];
  first.abort();
  await Promise.all(pages);
  expect(signals[0]?.aborted).toBe(false);
  second.abort();
  expect(signals[0]?.aborted).toBe(true);
});
