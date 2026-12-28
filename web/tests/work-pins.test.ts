import { describe, expect, test } from "bun:test";

import {
  activePinOf,
  canPinItem,
  findPin,
  openPinOf,
  openTaskRefOf,
  orderByIds,
  planPinMove,
  positionBetween,
  sortPins,
  visiblePins,
} from "@/app/shell/pins-section/model";

const pin = (id: string, position: number) => ({ id, position });

describe("shown pins", () => {
  test("shows the first five pins and counts the rest", () => {
    const pins = Array.from({ length: 8 }, (_, index) => index);
    expect(visiblePins(pins, false)).toEqual({ shown: [0, 1, 2, 3, 4], hidden: 3 });
    expect(visiblePins(pins, true)).toEqual({ shown: pins, hidden: 3 });
    expect(visiblePins([], false)).toEqual({ shown: [], hidden: 0 });
  });
});

describe("fractional positions", () => {
  test("between, after the last, before the first, and alone", () => {
    expect(positionBetween(1, 2)).toBe(1.5);
    expect(positionBetween(3, null)).toBe(4);
    expect(positionBetween(null, 1)).toBe(0);
    expect(positionBetween(null, null)).toBe(0);
  });

  test("moving down sends the pin above and below as neighbours", () => {
    const pins = [pin("a", 1), pin("b", 2), pin("c", 3), pin("d", 4)];
    const plan = planPinMove(pins, "a", 3);
    expect(plan?.pins.map((item) => item.id)).toEqual(["b", "c", "a", "d"]);
    expect(plan?.afterId).toBe("c");
    expect(plan?.beforeId).toBe("d");
    expect(plan?.position).toBe(3.5);
    expect(pins.map((item) => item.position)).toEqual([1, 2, 3, 4]);
  });

  test("moving up to the top has only a pin below", () => {
    const plan = planPinMove([pin("a", 1), pin("b", 2), pin("c", 3)], "c", 0);
    expect(plan?.pins.map((item) => item.id)).toEqual(["c", "a", "b"]);
    expect(plan?.afterId).toBeNull();
    expect(plan?.beforeId).toBe("a");
    expect(plan?.position).toBe(0);
  });

  test("moving to the bottom has only a pin above", () => {
    const plan = planPinMove([pin("a", 1), pin("b", 2), pin("c", 3)], "a", 3);
    expect(plan?.pins.map((item) => item.id)).toEqual(["b", "c", "a"]);
    expect(plan?.afterId).toBe("c");
    expect(plan?.beforeId).toBeNull();
    expect(plan?.position).toBe(4);
  });

  test("dropping in place or an unknown pin is a no-op", () => {
    const pins = [pin("a", 1), pin("b", 2)];
    expect(planPinMove(pins, "a", 0)).toBeNull();
    expect(planPinMove(pins, "a", 1)).toBeNull();
    expect(planPinMove(pins, "x", 0)).toBeNull();
  });

  test("only the moved pin changes position", () => {
    const plan = planPinMove([pin("a", 1), pin("b", 2), pin("c", 3)], "c", 1);
    expect(plan?.pins).toEqual([pin("a", 1), pin("c", 1.5), pin("b", 2)]);
  });

  test("sorts by position, then id", () => {
    expect(sortPins([pin("b", 2), pin("c", 1), pin("a", 2)]).map((item) => item.id)).toEqual([
      "c",
      "a",
      "b",
    ]);
  });

  test("a frozen drag order is kept while server data changes", () => {
    const fresh = [pin("b", 1), pin("a", 2), pin("n", 3)];
    expect(orderByIds(fresh, ["a", "b", "gone"]).map((item) => item.id)).toEqual(["a", "b", "n"]);
    expect(orderByIds(fresh, null)).toBe(fresh);
  });
});

describe("pinning rules", () => {
  test("a sub-task or an item of another division cannot be pinned", () => {
    expect(canPinItem({ divisionId: "D1", activeDivisionId: "d1" })).toBe(true);
    expect(canPinItem({ divisionId: "d1", activeDivisionId: "d1", parentTaskId: "p" })).toBe(false);
    expect(canPinItem({ divisionId: "d1", activeDivisionId: "d2" })).toBe(false);
    expect(canPinItem({ divisionId: "d1", activeDivisionId: null })).toBe(false);
  });

  test("finds the pin of an item by type and id", () => {
    const pins = [
      { item_type: "task" as const, item_id: "ABC" },
      { item_type: "project" as const, item_id: "def" },
    ];
    expect(findPin(pins, "task", "abc")).toBe(pins[0]!);
    expect(findPin(pins, "project", "abc")).toBeNull();
    expect(findPin(undefined, "task", "abc")).toBeNull();
  });
});

describe("open pin", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const taskPin = {
    id: "p1",
    item_type: "task" as const,
    task: { id: id(1), key: "ABC-1", title: "T", status: "todo" as const },
    project: null,
  };
  const projectPin = {
    id: "p2",
    item_type: "project" as const,
    task: null,
    project: { id: id(2), name: "P", status: "active" as const },
  };
  const pins = [projectPin, taskPin] as unknown as Parameters<typeof openPinOf>[0];

  test("open task ref comes from the task page or the sheet", () => {
    expect(openTaskRefOf("/tasks/ABC-12", {})).toBe("ABC-12");
    expect(openTaskRefOf("/tasks", { task: id(3).toUpperCase() })).toBe(id(3));
    expect(openTaskRefOf(`/projects/${id(1)}`, { task: id(3) })).toBe(id(3));
    expect(openTaskRefOf("/tasks", { task: "nope" })).toBe(null);
    expect(openTaskRefOf("/tasks", {})).toBe(null);
  });

  test("the open task wins over the project page under it", () => {
    expect(openPinOf(pins, id(1), id(2))).toEqual({ pinId: "p1", projectId: null });
    expect(openPinOf(pins, id(9), id(2))).toEqual({ pinId: "p2", projectId: id(2) });
    expect(openPinOf(pins, id(9), null)).toBeNull();
    expect(openPinOf([], id(1), id(2))).toBeNull();
  });

  test("a pinned project is active on its pin unless its project row was clicked", () => {
    const open = { pinId: "p2", projectId: id(2) };
    expect(activePinOf(open, null)).toBe("p2");
    expect(activePinOf(open, { projectId: id(2), from: "pin" })).toBe("p2");
    expect(activePinOf(open, { projectId: id(2), from: "project-row" })).toBeNull();
    expect(activePinOf(open, { projectId: id(3), from: "project-row" })).toBe("p2");
    expect(activePinOf({ pinId: "p1", projectId: null }, null)).toBe("p1");
    expect(activePinOf(null, null)).toBeNull();
  });
});
