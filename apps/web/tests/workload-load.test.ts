import { describe, expect, test } from "bun:test";

import type { DashboardWorkload } from "../src/api/generated/model/dashboardWorkload";
import type { UserSummary } from "../src/api/generated/model/userSummary";
import {
  median,
  moveCandidates,
  replacedPics,
  workloadView,
} from "../src/features/dashboard/workload-load";

const member = (id: string, open_task_count?: number) =>
  ({ id, name: id, open_task_count }) as UserSummary;
const load = (id: string, overdue = 0) => ({
  user: { id, name: id },
  done: 0,
  open: 0,
  overdue,
});
const workload = (people: ReturnType<typeof load>[]) =>
  ({ people }) as unknown as DashboardWorkload;

describe("median", () => {
  test("is the middle value, or the mean of the two middle values", () => {
    expect(median([])).toBeNull();
    expect(median([0])).toBe(0);
    expect(median([9, 1, 10])).toBe(9);
    expect(median([10, 2, 3, 9])).toBe(6);
  });
});

describe("workload view", () => {
  test("orders by open tasks, then overdue, then name, with unknown counts last", () => {
    const view = workloadView(
      workload([load("x"), load("b"), load("a"), load("c", 2), load("d")]),
      [member("a", 2), member("b", 2), member("c", 2), member("d", 7)],
    );
    expect(view.people.map((p) => p.user.id)).toEqual(["d", "c", "a", "b", "x"]);
    expect(view.people.at(-1)?.openTasks).toBeNull();
    expect(view.median).toBe(2);
    expect(view.most).toBe(7);
  });

  test("without counts there is no median and the scale stays above zero", () => {
    const view = workloadView(workload([load("a")]), []);
    expect(view.median).toBeNull();
    expect(view.most).toBe(1);
  });
});

describe("moving a task", () => {
  test("offers other members, the least loaded first", () => {
    const people = moveCandidates(
      [member("a", 5), member("b", 1), member("c", 0), member("d", 1)],
      [{ id: "c" }],
    );
    expect(people.map((p) => p.id)).toEqual(["b", "d", "a"]);
  });

  test("replaces only the chosen PIC and keeps the others", () => {
    const pics = [
      { id: "a", name: "a", is_primary: true },
      { id: "b", name: "b", is_primary: false },
    ];
    expect(replacedPics(pics as never, "a", "z")).toEqual(["z", "b"]);
    expect(replacedPics(pics as never, "b", "z")).toEqual(["a", "z"]);
  });
});
