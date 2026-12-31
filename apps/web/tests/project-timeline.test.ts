import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "bun:test";

import type { Task } from "../src/api/generated/model/task";
import {
  chunkOfDay,
  chunksBetween,
  holdsTasks,
  showOnTimelines,
  timelineKey,
  timelineParams,
  undatedKey,
  type TimelineChunk,
  type TimelineScope,
} from "../src/features/projects/timeline/timeline-cache";
import {
  aimedDates,
  datesFromDay,
  landingDay,
  periodCells,
  turnedDay,
  unitCells,
} from "../src/features/projects/timeline/timeline-dates";
import { dateAt, dayNo, timelineDateParam } from "../src/features/projects/timeline/timeline-days";
import { shortRange, weekRange } from "../src/features/projects/timeline/timeline-labels";
import { layoutGroups, rowKey } from "../src/features/projects/timeline/timeline-rows";

const makeTask = (id: string, patch: Partial<Task> = {}): Task =>
  ({
    id,
    title: id,
    project_id: "p1",
    status: "todo",
    assignees: [],
    start_date: "2026-03-02",
    due_date: "2026-03-04",
    archived_at: null,
    version: 1,
    ...patch,
  }) as Task;

const scope: TimelineScope = {
  divisionId: "d1",
  projectId: "p1",
  groupBy: "status",
  filters: {},
  status: undefined,
};
const chunk = chunkOfDay(dayNo("2026-03-02"));

function seeded(items: Task[], groupBy: TimelineScope["groupBy"] = "status") {
  const client = new QueryClient();
  const own = { ...scope, groupBy };
  const totals = new Map<string, number>();
  const rows: TimelineChunk["rows"] = [];
  for (const task of items) {
    const keys = groupBy === "status" ? [task.status] : task.assignees.map(({ id }) => id);
    for (const group of keys) {
      const row = totals.get(group) ?? 0;
      totals.set(group, row + 1);
      rows.push({ group, row, task_id: task.id });
    }
  }
  const { from, to } = timelineParams(own, chunk);
  client.setQueryData<TimelineChunk>(timelineKey(own, chunk), {
    from,
    to,
    groups: [...totals].map(([key, total]) => ({
      key,
      total,
      status: groupBy === "status" ? key : null,
      assignee: groupBy === "status" ? null : { id: key, name: key },
    })),
    rows,
    items,
    undated_total: 1,
    first_date: null,
    last_date: null,
    next_cursor: null,
    chunk,
    pageLimit: 3,
  } as unknown as TimelineChunk);
  return {
    client,
    read: () => client.getQueryData<TimelineChunk>(timelineKey(own, chunk))!,
  };
}

const placesIn = ({ rows }: TimelineChunk) =>
  rows.map(({ group, row, task_id: id }) => `${group}:${row}:${id}`).toSorted();
const totalsIn = ({ groups }: TimelineChunk) =>
  Object.fromEntries(groups.map(({ key, total }) => [key, total]));

describe("dates", () => {
  test("a day number and its date convert both ways", () => {
    for (const date of ["1969-12-31", "2024-02-29", "2026-12-31"]) {
      expect(dateAt(dayNo(date))).toBe(date);
    }
  });

  test("a date in the address must be a real day", () => {
    expect(timelineDateParam.parse("2026-02-28")).toBe("2026-02-28");
    expect(timelineDateParam.parse("2026-02-30")).toBeUndefined();
    expect(timelineDateParam.parse("9999-12-31")).toBeUndefined();
    expect(timelineDateParam.parse(["2026-02-28"])).toBeUndefined();
  });

  test("the arrows go to the start of a period, then to the one before", () => {
    const from = dayNo("2026-05-14");
    const turned = (scale: "week" | "month" | "quarter", day: number, by: 1 | -1) =>
      dateAt(turnedDay(scale, day, by));
    expect(turned("week", from, 1)).toBe("2026-05-18");
    expect(turned("month", from, -1)).toBe("2026-05-01");
    expect(turned("month", dayNo("2026-01-01"), -1)).toBe("2025-12-01");
    expect(turned("quarter", from, 1)).toBe("2026-07-01");
    expect(turned("quarter", dayNo("2026-01-01"), -1)).toBe("2025-10-01");
  });

  test("time cells touch each other and cover the range", () => {
    const [from, to] = [dayNo("2025-12-20"), dayNo("2026-04-10")];
    for (const scale of ["week", "month", "quarter"] as const) {
      for (const cells of [periodCells(scale, from, to), unitCells(scale, from, to)]) {
        expect(cells[0]!.from).toBeLessThanOrEqual(from);
        expect(cells.at(-1)!.to).toBeGreaterThanOrEqual(to);
        cells.slice(1).forEach((cell, i) => expect(cell.from).toBe(cells[i]!.to));
      }
    }
  });

  test("dragging moves both dates or one end, never past the other", () => {
    const task = { start_date: "2026-03-02", due_date: "2026-03-04" };
    expect(aimedDates(task, "move", 3)).toEqual({ start: "2026-03-05", due: "2026-03-07" });
    expect(aimedDates(task, "end", 2)).toEqual({ start: "2026-03-02", due: "2026-03-06" });
    expect(aimedDates(task, "end", -9)).toEqual({ start: "2026-03-02", due: "2026-03-02" });
    expect(aimedDates(task, "start", 9)).toEqual({ start: "2026-03-04", due: "2026-03-04" });
  });

  test("a task without a start date gets one only when it is stretched", () => {
    const task = { start_date: null, due_date: "2026-03-04" };
    expect(aimedDates(task, "move", 1)).toEqual({ start: null, due: "2026-03-05" });
    expect(aimedDates(task, "end", 2)).toEqual({ start: "2026-03-04", due: "2026-03-06" });
    expect(aimedDates(task, "start", -2)).toEqual({ start: "2026-03-02", due: "2026-03-04" });
    expect(aimedDates(task, "start", 0)).toEqual({ start: null, due: "2026-03-04" });
  });

  test("a due date before the start date drops the start date", () => {
    const task = { start_date: "2026-03-02", due_date: null };
    expect(datesFromDay(task, "2026-03-05").start).toBe("2026-03-02");
    expect(datesFromDay(task, "2026-03-01").start).toBeNull();
  });

  test("a project far from today opens at its first task", () => {
    const today = dayNo("2026-03-02");
    expect(landingDay(today, null, null)).toBeNull();
    expect(landingDay(today, "2026-03-20", "2026-05-01")).toBeNull();
    expect(landingDay(today, "2031-01-07", "2031-01-07")).toBe(dayNo("2031-01-07"));
    expect(landingDay(today, "2019-01-07", "2019-02-07")).toBe(dayNo("2019-01-07"));
  });

  test("ranges name the month once, and both months when they differ", () => {
    const cell = (from: string) => ({ from: dayNo(from), to: dayNo(from) + 7 });
    expect(weekRange("id", cell("2026-03-09"))).toBe("9–15");
    expect(weekRange("id", cell("2026-12-28"))).toBe("28 Des – 3 Jan");
    expect(shortRange("id", dayNo("2026-03-09"), dayNo("2026-03-09"))).toBe("9 Mar");
  });
});

describe("rows", () => {
  const tasks = [makeTask("a"), makeTask("b"), makeTask("c", { status: "done" })];
  const groups = [
    { key: "todo", status: "todo" as const, assignee: null, total: 2 },
    { key: "done", status: "done" as const, assignee: null, total: 1 },
  ];
  const rowOf = { [rowKey("todo", "a")]: 0, [rowKey("todo", "b")]: 1, [rowKey("done", "c")]: 0 };
  const layout = (patch: Partial<Parameters<typeof layoutGroups>[0]> = {}) =>
    layoutGroups({ groups, rowOf, tasks, by: "status", folded: [], canAdd: true, ...patch });

  test("groups stack with one empty row to add in", () => {
    const [todo, done] = layout();
    expect([todo!.top, todo!.height, done!.top, done!.height]).toEqual([0, 3, 3, 2]);
    expect(done!.rows.map(({ task, at }) => [task.id, at])).toEqual([["c", 3]]);
  });

  test("a folded group keeps its heading only", () => {
    const [todo, done] = layout({ folded: ["todo"] });
    expect([todo!.height, todo!.rows.length, todo!.adds, done!.top]).toEqual([1, 0, false, 1]);
  });

  test("a closed project has no room to add", () => {
    expect(layout({ canAdd: false }).map(({ adds, height }) => [adds, height])).toEqual([
      [false, 2],
      [false, 1],
    ]);
    expect(layout({ groups: [], tasks: [], canAdd: false })).toEqual([]);
    expect(layout({ groups: [], tasks: [] }).map(({ key }) => key)).toEqual(["todo"]);
  });

  test("a task with two assignees has a row in both groups", () => {
    const people = [
      { id: "u1", name: "Ani" },
      { id: "u2", name: "Budi" },
    ];
    const shown = layout({
      by: "assignee",
      tasks: [makeTask("a", { assignees: people as Task["assignees"] })],
      groups: people.map((assignee) => ({ key: assignee.id, status: null, assignee, total: 1 })),
      rowOf: { [rowKey("u1", "a")]: 0, [rowKey("u2", "a")]: 0 },
    });
    expect(shown.map(({ key, rows }) => [key, rows.length])).toEqual([
      ["u1", 1],
      ["u2", 1],
      ["none", 0],
    ]);
  });
});

describe("cached timelines", () => {
  test("parts are asked for in equal pieces that touch", () => {
    const [first, second] = chunksBetween(dayNo("2026-01-01"), dayNo("2026-12-31"));
    expect(second).toBe(first! + 1);
    expect(dayNo(timelineParams(scope, second!).from)).toBe(
      dayNo(timelineParams(scope, first!).to) + 1,
    );
  });

  test("new dates keep the row", () => {
    const { client, read } = seeded([makeTask("a"), makeTask("b")]);
    showOnTimelines(client, makeTask("a", { due_date: "2026-03-09", version: 2 }));
    expect(placesIn(read())).toEqual(["todo:0:a", "todo:1:b"]);
    expect(read().items.find(({ id }) => id === "a")?.due_date).toBe("2026-03-09");
  });

  test("another status closes the gap and adds a row at the end", () => {
    const { client, read } = seeded([
      makeTask("a"),
      makeTask("b"),
      makeTask("c", { status: "done" }),
    ]);
    showOnTimelines(client, makeTask("a", { status: "done" }));
    expect(placesIn(read())).toEqual(["done:0:c", "done:1:a", "todo:0:b"]);
    expect(totalsIn(read())).toEqual({ todo: 1, done: 2 });
  });

  test("the last task leaves with its group and comes back with it", () => {
    const { client, read } = seeded([makeTask("a")]);
    showOnTimelines(client, makeTask("a", { status: "done" }));
    expect(totalsIn(read())).toEqual({ done: 1 });
    showOnTimelines(client, makeTask("a"));
    expect(totalsIn(read())).toEqual({ todo: 1 });
  });

  test("a due date moves a task from the undated list to a row, and back", () => {
    const { client, read } = seeded([]);
    const loose = makeTask("u", { start_date: null, due_date: null });
    client.setQueryData(undatedKey(scope), {
      pages: [{ items: [loose], next_cursor: null }],
      pageParams: [undefined],
    });
    const listed = () =>
      client
        .getQueryData<{ pages: { items: Task[] }[] }>(undatedKey(scope))!
        .pages.flatMap(({ items }) => items.map(({ id }) => id));
    showOnTimelines(client, makeTask("u"));
    expect([placesIn(read()), read().undated_total, listed()]).toEqual([["todo:0:u"], 0, []]);
    showOnTimelines(client, loose);
    expect([placesIn(read()), read().undated_total, listed()]).toEqual([[], 1, ["u"]]);
  });

  test("a created task does not lower the undated count", () => {
    const { client, read } = seeded([]);
    showOnTimelines(client, makeTask("n"), { created: true });
    expect([read().undated_total, totalsIn(read())]).toEqual([1, { todo: 1 }]);
  });

  test("only parts between the first and last date hold tasks", () => {
    const bounds = { first: "2026-03-02", last: "2026-12-31" };
    const last = chunkOfDay(dayNo("2026-12-31"));
    expect([chunk - 1, chunk, last, last + 1].map((part) => holdsTasks(bounds, part))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(holdsTasks({ first: null, last: null }, chunk)).toBe(false);
  });

  test("a task moved past the last date shows in a part that was never asked for", () => {
    const { client, read } = seeded([makeTask("a")]);
    client.setQueryData<TimelineChunk>(timelineKey(scope, chunk), (data) => ({
      ...data!,
      first_date: "2026-03-02",
      last_date: "2026-03-04",
    }));
    const far = timelineKey(scope, chunk + 4);
    const nearby = timelineKey(scope, chunk + 1);
    for (const queryKey of [far, nearby]) client.getQueryCache().build(client, { queryKey });
    const { from } = timelineParams(scope, chunk + 4);
    showOnTimelines(client, makeTask("a", { start_date: from, due_date: from, version: 2 }));
    const moved = client.getQueryData<TimelineChunk>(far)!;
    expect([placesIn(moved), totalsIn(moved), moved.chunk]).toEqual([
      ["todo:0:a"],
      { todo: 1 },
      chunk + 4,
    ]);
    expect([read().items, read().last_date]).toEqual([[], from]);
    expect(client.getQueryData(nearby)).toBeUndefined();
  });

  test("another project is left alone", () => {
    const { client, read } = seeded([makeTask("a")]);
    const before = read();
    showOnTimelines(client, makeTask("a", { project_id: "p2", status: "done" }));
    expect(read()).toBe(before);
  });
});
