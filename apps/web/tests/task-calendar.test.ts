import { QueryClient } from "@tanstack/react-query";
import { describe, expect, test } from "bun:test";

import type { Task } from "../src/api/generated/model/task";
import { createAddDraft } from "../src/features/tasks/calendar/add-draft";
import {
  addToCalendar,
  chunkKey,
  chunkOf,
  chunkParams,
  chunksOf,
  showOnCalendars,
  type CalendarChunk,
  type CalendarScope,
} from "../src/features/tasks/calendar/calendar-cache";
import {
  chosenDay,
  daysOfWeek,
  firstWeekOf,
  mondayAt,
  monthAfter,
  monthForWeek,
  monthGrid,
  monthParam,
  monthsInWeek,
  placeOf,
  searchOfPlace,
  shownDay,
  weekForMonth,
  weekNo,
} from "../src/features/tasks/calendar/calendar-dates";
import { nextStop } from "../src/features/tasks/calendar/calendar-keys";
import {
  columnSpan,
  inCalendarOrder,
  movedDates,
  planWeek,
} from "../src/features/tasks/calendar/calendar-layout";
import { toneOf } from "../src/features/tasks/calendar/calendar-labels";
import {
  addressOf,
  recallCalendar,
  rememberCalendar,
} from "../src/features/tasks/calendar/calendar-session";
import {
  leadingMonth,
  monthGeometry,
  rowSize,
  topToShow,
} from "../src/features/tasks/calendar/month-scroll";
import { changedDates, finishActionOf } from "../src/features/tasks/calendar/use-calendar-changes";
import { findKnownTask } from "../src/features/tasks/known-task";
import { addDays } from "../src/shared/lib/org-date";

const today = "2026-12-31";
const me = "u1";

function task(id: string, start: string | null, due: string | null, rest: Partial<Task> = {}) {
  return {
    id,
    key: `OPE-${id}`,
    title: id,
    start_date: start,
    due_date: due,
    status: "todo",
    version: 1,
    archived_at: null,
    review_required: false,
    revision_requested: false,
    assignees: [],
    context: { type: "standalone" },
    ...rest,
  } as unknown as Task;
}

describe("weeks and months", () => {
  test("weeks start on Monday and never repeat between months", () => {
    expect(daysOfWeek(weekNo(today))).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    expect(weekNo("2027-01-03")).toBe(weekNo("2026-12-28"));
    expect(weekNo("2027-01-04")).toBe(weekNo("2026-12-28") + 1);
    expect(mondayAt(firstWeekOf("2027-01"))).toBe("2026-12-28");
    expect(monthsInWeek(weekNo(today))).toEqual([
      ["2026-12", 4],
      ["2027-01", 3],
    ]);
    expect(monthsInWeek(weekNo("2026-12-07"))).toEqual([["2026-12", 7]]);
  });

  test("months step over the year and stay in range", () => {
    expect(monthAfter("2026-12", 1)).toBe("2027-01");
    expect(monthAfter("2027-01", -1)).toBe("2026-12");
    expect(monthAfter("9999-12", 1)).toBe("9999-12");
    expect(monthGrid("2026-12")).toHaveLength(42);
    expect(monthGrid("2026-12")[0]).toBe("2026-11-30");
    expect(monthParam.parse("2026-13")).toBeUndefined();
    expect(monthParam.parse("2026-02")).toBe("2026-02");
  });
});

describe("the place in the address", () => {
  test("round trip for both scales", () => {
    for (const search of [
      { month: "2027-03", since: undefined, week: undefined },
      { month: "2027-03", since: "2027-02-22", week: undefined },
      { month: undefined, since: undefined, week: "2027-03-15" },
    ]) {
      expect(searchOfPlace(placeOf(search, today))).toEqual(search);
    }
  });

  test("without a date it is this month, and a far week is ignored", () => {
    expect(placeOf({}, today)).toEqual({
      scale: "month",
      month: "2026-12",
      week: firstWeekOf("2026-12"),
    });
    expect(placeOf({ month: "2026-12", since: "2020-01-06" }, today)).toEqual(placeOf({}, today));
  });

  test("changing the scale keeps the place", () => {
    expect(monthForWeek(weekNo(today), today, null)).toBe("2026-12");
    expect(monthForWeek(weekNo(today), today, "2027-01")).toBe("2027-01");
    expect(monthForWeek(weekNo("2027-03-29"), today, "2026-12")).toBe("2027-04");
    expect(weekForMonth("2027-05", "2027-05-12", today)).toBe(weekNo("2027-05-12"));
    expect(weekForMonth("2026-12", undefined, today)).toBe(weekNo(today));
    expect(weekForMonth("2027-05", "2026-01-01", today)).toBe(firstWeekOf("2027-05"));
  });

  test("the chosen day falls back to today, then to the first day", () => {
    const days = monthGrid("2026-12");
    expect(shownDay(days, "2026-12-09", today, "2026-12")).toBe("2026-12-09");
    expect(shownDay(days, "2027-05-09", today, "2026-12")).toBe(today);
    expect(shownDay(monthGrid("2027-05"), undefined, today, "2027-05")).toBe("2027-05-01");
    expect(shownDay(daysOfWeek(weekNo("2027-05-12")), undefined, today, null)).toBe("2027-05-10");
  });
});

describe("bars in a week", () => {
  const week = weekNo("2027-01-11");
  const plan = (tasks: Task[], options: Partial<Parameters<typeof planWeek>[2]> = {}) =>
    planWeek(week, inCalendarOrder(tasks), { slots: 4, open: false, pinned: null, ...options });

  test("a long bar fills the week and is open at both sides", () => {
    const [bar] = plan([task("a", "2027-01-05", "2027-01-20")]).segments;
    expect(bar).toMatchObject({ from: 0, to: 6, starts: false, ends: false, lane: 0 });
    const [end] = planWeek(week + 1, [task("a", "2027-01-05", "2027-01-20")], {
      slots: 4,
      open: false,
      pinned: null,
    }).segments;
    expect(end).toMatchObject({ from: 0, to: 2, starts: false, ends: true });
  });

  test("a start after the due date is drawn on the due date only", () => {
    const [bar] = plan([task("a", "2027-01-16", "2027-01-13")]).segments;
    expect(bar).toMatchObject({ from: 2, to: 2, starts: true, ends: true });
  });

  test("bars never overlap in a lane", () => {
    const { segments, lanes } = plan(
      [
        task("a", "2027-01-11", "2027-01-13"),
        task("b", "2027-01-12", "2027-01-15"),
        task("c", "2027-01-14", "2027-01-14"),
      ],
      { open: true },
    );
    expect(lanes).toBe(2);
    expect(segments.map(({ task: { id }, lane }) => [id, lane])).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 0],
    ]);
  });

  const crowd = (count: number) =>
    Array.from({ length: count }, (_, i) => task(`t${i}`, null, "2027-01-13"));

  test("more than fits is counted, a single hidden bar is shown instead", () => {
    expect(plan(crowd(4)).segments).toHaveLength(4);
    expect(plan(crowd(4)).hidden[2]).toBe(0);
    expect(plan(crowd(6)).segments).toHaveLength(3);
    expect(plan(crowd(6)).hidden).toEqual([0, 0, 3, 0, 0, 0, 0]);
    expect(plan(crowd(6), { open: true }).segments).toHaveLength(6);
  });

  test("the pinned task stays visible", () => {
    const { segments, hidden } = plan(crowd(6), { pinned: "t5" });
    expect(segments.some((segment) => segment.task.id === "t5")).toBe(true);
    expect(hidden[2]).toBe(3);
  });

  test("weekend columns have half the width", () => {
    expect(columnSpan(0, 6)).toEqual({ left: "0%", width: "100%" });
    expect(parseFloat(columnSpan(5, 5).width) * 2).toBeCloseTo(parseFloat(columnSpan(0, 0).width));
  });
});

describe("changing dates", () => {
  const dated = task("a", "2027-01-12", "2027-01-14");

  test("moving shifts both dates, the right edge only the due date", () => {
    expect(movedDates(dated, "move", 7, addDays)).toEqual({
      start: "2027-01-19",
      due: "2027-01-21",
    });
    expect(movedDates(dated, "end", 2, addDays)).toEqual({
      start: "2027-01-12",
      due: "2027-01-16",
    });
    expect(movedDates(dated, "end", -9, addDays).due).toBe("2027-01-12");
    expect(movedDates(task("a", null, "2027-01-14"), "move", 1, addDays)).toEqual({
      start: null,
      due: "2027-01-15",
    });
  });

  test("only changed dates are sent", () => {
    expect(changedDates(dated, { start_date: "2027-01-12", due_date: "2027-01-15" })).toEqual({
      due_date: "2027-01-15",
    });
    expect(changedDates(dated, { start_date: "2027-01-12", due_date: "2027-01-14" })).toBeNull();
  });

  test("the check needs the right to edit and to be PIC", () => {
    const permissions = { can_edit: true, can_submit: true, move_targets: ["done"] };
    const mine = (rest: Partial<Task>) =>
      task("a", null, today, {
        assignees: [{ id: me, name: "A" }],
        permissions,
        ...rest,
      } as unknown as Partial<Task>);
    expect(finishActionOf(mine({}), me)).toBe("done");
    expect(finishActionOf(mine({ review_required: true }), me)).toBe("submit");
    expect(finishActionOf(mine({}), "someone")).toBeNull();
    expect(finishActionOf(mine({ status: "review" }), me)).toBeNull();
    expect(
      finishActionOf(mine({ permissions: { ...permissions, can_edit: false } } as never), me),
    ).toBeNull();
  });
});

test("the colour follows the status, late wins, today is not late", () => {
  expect(toneOf(task("a", null, "2026-12-30", { status: "blocked" }), today)).toBe("late");
  expect(toneOf(task("a", null, today, { status: "blocked" }), today)).toBe("warning");
  expect(toneOf(task("a", null, today, { status: "review" }), today)).toBe("info");
  expect(toneOf(task("a", null, today), today)).toBe("neutral");
  expect(toneOf(task("a", null, "2026-12-01", { status: "done" }), today)).toBe("neutral");
});

describe("loaded chunks", () => {
  const scope: CalendarScope = {
    divisionId: "d1",
    filters: { due: "today", q: "x" },
    withSubtasks: false,
  };
  const chunk = chunkOf(weekNo("2027-01-13"));
  const fill = (queryClient: QueryClient, at: number, items: Task[]) =>
    queryClient.setQueryData<CalendarChunk>(chunkKey(scope, at), {
      chunk: at,
      items,
      next_cursor: null,
      pageLimit: 3,
    });
  const idsIn = (queryClient: QueryClient, at: number) =>
    queryClient.getQueryData<CalendarChunk>(chunkKey(scope, at))?.items.map(({ id }) => id);

  test("a chunk asks for at most 42 days in bounded pages and never sends the due filter", () => {
    const params = chunkParams(scope, chunk);
    expect(params).toMatchObject({ division_id: "d1", q: "x", limit: 100 });
    expect(params.due).toBeUndefined();
    expect(params.include_subtasks).toBeUndefined();
    expect(addDays(params.range_from!, 41)).toBe(params.range_to!);
    expect(chunkParams({ ...scope, withSubtasks: true }, chunk).include_subtasks).toBe(true);
    expect(chunksOf(chunk * 6 + 5, chunk * 6 + 6)).toEqual([chunk, chunk + 1]);
  });

  test("chunks stop at the first and last week that can be shown", () => {
    const last = chunksOf(weekNo("9999-12-20"), weekNo("9999-12-20") + 9);
    expect(last).toHaveLength(1);
    expect(chunkParams(scope, last[0]!).range_to).toBe("9999-12-26");
    expect(chunkParams(scope, chunkOf(weekNo("1000-01-06"))).range_from).toBe("1000-01-06");
  });

  test("a moved task leaves one chunk and appears in the next", () => {
    const queryClient = new QueryClient();
    fill(queryClient, chunk, [task("a", null, "2027-01-13")]);
    fill(queryClient, chunk + 1, []);
    showOnCalendars(queryClient, task("a", null, mondayAt((chunk + 1) * 6)));
    expect([idsIn(queryClient, chunk), idsIn(queryClient, chunk + 1)]).toEqual([[], ["a"]]);
    showOnCalendars(queryClient, task("a", null, mondayAt((chunk + 1) * 6), { status: "done" }));
    expect(idsIn(queryClient, chunk + 1)).toEqual([]);
    showOnCalendars(queryClient, task("other", null, "2027-01-13"));
    expect(idsIn(queryClient, chunk)).toEqual([]);
  });

  test("a created task joins the loaded chunks once", () => {
    const queryClient = new QueryClient();
    fill(queryClient, chunk, []);
    const made = task("a", null, mondayAt(chunk * 6));
    addToCalendar(queryClient, scope, made);
    addToCalendar(queryClient, scope, made);
    expect(idsIn(queryClient, chunk)).toEqual(["a"]);
    expect(idsIn(queryClient, chunk + 1)).toBeUndefined();
  });

  test("the task page finds a task in a chunk", () => {
    const queryClient = new QueryClient();
    fill(queryClient, chunk, [task("a", null, "2027-01-13")]);
    expect(findKnownTask(queryClient, "a")?.title).toBe("a");
  });
});

describe("the title being typed", () => {
  test("it survives a failed save and is cleared by a successful one", async () => {
    const draft = createAddDraft();
    draft.write("  Stok rak  ");
    const sent: string[] = [];
    await draft.save(async (title) => {
      sent.push(title);
      await draft.save(async () => true);
      expect(draft.read().saving).toBe(true);
      return false;
    });
    expect(sent).toEqual(["Stok rak"]);
    expect(draft.read()).toEqual({ title: "  Stok rak  ", saving: false });
    await draft.save(async () => true);
    expect(draft.read()).toEqual({ title: "", saving: false });
    await draft.save(async () => {
      throw new Error("empty titles are not sent");
    });
  });

  test("focus is taken once per press", () => {
    const draft = createAddDraft();
    draft.askFocus();
    expect([draft.takeFocus(), draft.takeFocus()]).toEqual([true, false]);
  });
});

test("the day chosen on a phone comes from the address", () => {
  expect(chosenDay({ month: "2027-03", day: "2027-03-18" }, today)).toBe("2027-03-18");
  expect(chosenDay({ month: "2027-03" }, today)).toBe("2027-03-01");
  expect(chosenDay({ month: "2026-12" }, today)).toBe(today);
  expect(chosenDay({ week: "2027-03-15", day: "2027-03-17" }, today)).toBe("2027-03-17");
});

describe("the scrolling month", () => {
  const rows = { day: 28, lane: 30, slots: 4, smallestDay: 24 };

  test("five rows fit when only a little height is missing", () => {
    const tight = rowSize(733, rows);
    expect(tight).toMatchObject({ row: 146, day: 24, slots: 4 });
    expect(tight.row * 5).toBeLessThanOrEqual(733);
    expect(rowSize(700, rows)).toMatchObject({ row: 150, day: 28, slots: 4 });
    expect(rowSize(913, rows)).toMatchObject({ row: 182, day: 28, slots: 5 });
  });

  test("showing a week never cuts the first row", () => {
    const at = weekNo(today);
    const short = monthGeometry(at, rowSize(600, rows), new Map());
    const from = short.topOf(at - 4);
    const top = topToShow(short, from, at);
    expect(short.weekAt(top)).toEqual({ week: at - 3, offset: 0 });
    expect(topToShow(short, from, at - 3)).toBe(from);
    const tiny = monthGeometry(at, rowSize(100, rows), new Map());
    expect(topToShow(tiny, tiny.topOf(at - 4), at)).toBe(tiny.topOf(at));
  });

  const size = { row: 100, slots: 4, day: 28, lane: 30, view: 500 };
  const base = weekNo(today);

  test("positions and weeks agree, also with a taller week", () => {
    const geometry = monthGeometry(base, size, new Map([[base, 60]]));
    for (const week of [base - 3, base, base + 1, base + 40]) {
      expect(geometry.weekAt(geometry.topOf(week))).toEqual({ week, offset: 0 });
      expect(geometry.weekAt(geometry.topOf(week) + geometry.heightOf(week) - 1).week).toBe(week);
    }
    expect(geometry.topOf(base + 1) - geometry.topOf(base)).toBe(160);
  });

  test("the title changes only with a clear lead", () => {
    const geometry = monthGeometry(base, size, new Map());
    const shown = (week: number, current: string) =>
      leadingMonth(
        geometry,
        { top: geometry.topOf(week), view: 500, from: week, to: week + 5 },
        current,
      );
    expect(shown(firstWeekOf("2027-03"), "2027-02")).toBe("2027-03");
    const between = base - 2;
    const kept = shown(between, "2026-12");
    expect(["2026-12", "2027-01"]).toContain(kept);
    expect(shown(between, kept)).toBe(kept);
  });
});

test("arrow keys step between bars and days", () => {
  const lanes = { add: -1, more: 1000 };
  const at = (id: string, week: number, from: number, to: number, lane: number) => ({
    id,
    week,
    from,
    to,
    lane,
  });
  const a = at("a", 1, 0, 2, 0);
  const b = at("b", 1, 1, 1, 1);
  const c = at("c", 2, 0, 0, 0);
  const add = [1, 2].flatMap((week) =>
    Array.from({ length: 7 }, (_, day) => at(`add${week}${day}`, week, day, day, -1)),
  );
  const stops = [a, b, c, ...add];
  const go = (me: (typeof stops)[number], step: number) => nextStop(stops, me, step, lanes)?.id;
  expect(go(a, 7)).toBe("b");
  expect(go(b, -7)).toBe("a");
  expect(go(a, -7)).toBe("add10");
  expect(go(a, 1)).toBe("add13");
  expect(go(b, 7)).toBe("add21");
  expect(go(add[6]!, 1)).toBe("add20");
  expect(go(c, -1)).toBe("add16");
});

test("the calendar position comes back with its history entry or the back link only", () => {
  const state = (key: string, back?: true) =>
    ({ __TSR_key: key, ...(back ? { palemoReturn: back } : {}) }) as never;
  const position = {
    entry: "k1",
    address: addressOf({ month: "2027-01" }),
    spot: { week: 2974, offset: 12, month: "2027-01" },
    seenMonth: true,
    top: 0,
    expanded: [],
    pinned: null,
    adding: { date: "2027-01-13", title: "Draft" },
    opened: { taskId: "a", segment: "a/2974" },
  };
  rememberCalendar(["d1", "all"], position);
  expect(recallCalendar(["d1", "all"], state("k1"))).toEqual(position);
  expect(recallCalendar(["d1", "all"], state("k2", true))).toEqual(position);
  expect(recallCalendar(["d1", "all"], state("k2"))).toBeNull();
  expect(recallCalendar(["d1", "assigned"], state("k1"))).toBeNull();
});
