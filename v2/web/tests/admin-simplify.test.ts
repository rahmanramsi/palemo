import { describe, expect, test } from "bun:test";

import { pickWorkloadDivision } from "../src/features/dashboard/workload-division";
import { submitterIsOnlyPic } from "../src/features/reviews/people";

const options = [{ id: "bd" }, { id: "ops" }, { id: "fin" }];
const counts = new Map([
  ["bd", 0],
  ["ops", 7],
  ["fin", 3],
]);

describe("pickWorkloadDivision", () => {
  test("skips an own division without members", () => {
    expect(
      pickWorkloadDivision({ options, remembered: null, own: ["bd", "fin"], memberCounts: counts }),
    ).toBe("fin");
  });

  test("falls back to the division with most members", () => {
    expect(
      pickWorkloadDivision({ options, remembered: null, own: ["bd"], memberCounts: counts }),
    ).toBe("ops");
  });

  test("keeps the division the user chose before", () => {
    expect(
      pickWorkloadDivision({ options, remembered: "bd", own: ["fin"], memberCounts: counts }),
    ).toBe("bd");
  });

  test("ignores divisions the user cannot view", () => {
    expect(
      pickWorkloadDivision({
        options: [{ id: "fin" }],
        remembered: "ops",
        own: ["ops"],
        memberCounts: counts,
      }),
    ).toBe("fin");
  });

  test("uses own division order while counts are unknown", () => {
    expect(
      pickWorkloadDivision({
        options,
        remembered: null,
        own: [null, "bd"],
        memberCounts: undefined,
      }),
    ).toBe("bd");
  });
});

const person = (id: string) => ({ id, name: id });
const review = (submitter: string, assignee: string | null) => ({
  submitted_by: person(submitter),
  task: {
    id: "t",
    title: "T",
    due_date: null,
    assignee: assignee ? person(assignee) : null,
    context: { type: "standalone" as const },
  },
});

describe("submitterIsOnlyPic", () => {
  test("true when the only PIC submitted", () => {
    expect(
      submitterIsOnlyPic(review("a", "a"), {
        assignees: [{ id: "a", name: "a", is_primary: true }],
      }),
    ).toBe(true);
  });

  test("false when another PIC shares the task", () => {
    expect(
      submitterIsOnlyPic(review("a", "a"), {
        assignees: [
          { id: "a", name: "a", is_primary: true },
          { id: "b", name: "b", is_primary: false },
        ],
      }),
    ).toBe(false);
  });

  test("uses the primary PIC before the task loads", () => {
    expect(submitterIsOnlyPic(review("a", "b"), undefined)).toBe(false);
    expect(submitterIsOnlyPic(review("a", "a"), undefined)).toBe(true);
  });
});
