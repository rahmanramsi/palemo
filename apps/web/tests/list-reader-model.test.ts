import { describe, expect, test } from "bun:test";

import {
  currentIndex,
  openedFromList,
  steppedInReader,
} from "../src/shared/list-reader/history-state";
import {
  noteLeftReader,
  recallList,
  rememberList,
  takeLeftReader,
  takeWantedFocus,
  wantFocus,
} from "../src/shared/list-reader/list-memory";
import {
  focusAfterChange,
  isCollapsed,
  keyCommand,
  nextPosition,
  revealOffset,
  shownItems,
  stepKey,
  stepsBackToList,
  type KeyArea,
} from "../src/shared/list-reader/model";
import { createPrefetchGate } from "../src/shared/list-reader/prefetch-gate";

const keys = ["a", "b", "c", "d"];

describe("groups", () => {
  const late = { id: "late", label: "Late", collapsible: true, items: ["a", "b"] };
  const done = { ...late, id: "done", items: ["c"], defaultCollapsed: true };

  test("a collapsed group leaves the reading order", () => {
    expect(shownItems([late, done], {})).toEqual(["a", "b"]);
    expect(shownItems([late, done], { late: true, done: false })).toEqual(["c"]);
  });

  test("a group without a label or without collapsible never collapses", () => {
    expect(isCollapsed({ id: "x", collapsible: true, defaultCollapsed: true }, {})).toBe(false);
    expect(isCollapsed({ id: "x", label: "X" }, { x: true })).toBe(false);
  });
});

describe("stepKey", () => {
  test("moves by one and stops at both ends", () => {
    expect(stepKey(keys, "b", 1, 1)).toBe("c");
    expect(stepKey(keys, "b", 1, -1)).toBe("a");
    expect(stepKey(keys, "d", 3, 1)).toBeNull();
    expect(stepKey(keys, "a", 0, -1)).toBeNull();
  });

  test("starts at the first row when nothing is selected", () => {
    expect(stepKey(keys, null, 3, 1)).toBe("a");
    expect(stepKey(keys, null, 3, -1)).toBeNull();
    expect(stepKey([], null, 0, 1)).toBeNull();
  });

  test("continues from the place of a row that left the list", () => {
    const left = ["a", "b", "d"];
    expect(stepKey(left, "c", 2, 1)).toBe("d");
    expect(stepKey(left, "c", 2, -1)).toBe("b");
    expect(stepKey(["a"], "c", 2, 1)).toBeNull();
    expect(stepKey(["a"], "c", 2, -1)).toBe("a");
  });
});

describe("nextPosition", () => {
  test("keeps the place of the selected row after it leaves the list", () => {
    const at = nextPosition({ key: null, index: 0 }, keys, "c");
    expect(at).toEqual({ key: "c", index: 2 });
    expect(nextPosition(at, ["a", "b", "d"], "c")).toBe(at);
    expect(nextPosition(at, keys, "c")).toBe(at);
  });

  test("does not carry a place over to another unknown row", () => {
    expect(nextPosition({ key: "c", index: 2 }, keys, "z")).toEqual({ key: "z", index: 0 });
  });
});

describe("keyCommand", () => {
  const run = (key: string, area: KeyArea, single = false, open = true) =>
    keyCommand({ key, area, single, open });

  test("J and K work everywhere, arrows only from the list or the page", () => {
    expect(run("j", "reader")).toBe("next");
    expect(run("k", "other")).toBe("previous");
    expect(run("ArrowDown", "list")).toBe("next");
    expect(run("ArrowUp", "page")).toBe("previous");
    expect(run("ArrowDown", "reader")).toBeNull();
    expect(run("ArrowDown", "other")).toBeNull();
  });

  test("arrows scroll the open item in one column", () => {
    expect(run("ArrowDown", "page", true)).toBeNull();
    expect(run("ArrowDown", "list", true, false)).toBe("next");
  });

  test("Escape closes in one column and returns to the row in two", () => {
    expect(run("Escape", "reader", true)).toBe("close");
    expect(run("Escape", "reader")).toBe("leave-reader");
    expect(run("Escape", "list")).toBeNull();
    expect(run("Escape", "list", true, false)).toBeNull();
  });

  test("other keys pass through", () => {
    expect(run("Enter", "list")).toBeNull();
    expect(run("J", "list")).toBeNull();
  });
});

describe("focusAfterChange", () => {
  const base = {
    wanted: null,
    single: false,
    previousKey: null,
    selectedKey: "b",
    focusInList: false,
  };

  test("follows the action that made the change", () => {
    expect(focusAfterChange({ ...base, wanted: "next" })).toEqual({ target: "next", key: "b" });
  });

  test("two columns leave focus alone unless it was in the list", () => {
    expect(focusAfterChange(base)).toBeNull();
    expect(focusAfterChange({ ...base, focusInList: true })).toEqual({ target: "row", key: "b" });
  });

  test("one column goes to the item and back to its row", () => {
    expect(focusAfterChange({ ...base, single: true })).toEqual({ target: "reader", key: "b" });
    expect(
      focusAfterChange({ ...base, single: true, previousKey: "b", selectedKey: null }),
    ).toEqual({ target: "row", key: "b" });
  });
});

describe("history", () => {
  test("closing returns over every entry added since the list", () => {
    expect(stepsBackToList(5, 5)).toBe(1);
    expect(stepsBackToList(7, 5)).toBe(3);
  });

  test("an item opened from elsewhere has no list entry to return to", () => {
    expect(stepsBackToList(5, undefined)).toBe(0);
    expect(stepsBackToList(2, 5)).toBe(0);
    expect(stepsBackToList(0, 0)).toBe(0);
  });

  test("stepping keeps the opening entry and drops other state", () => {
    const opened = openedFromList({ __TSR_index: 3, palemoOverlay: "new" });
    expect(opened).toEqual({ palemoListReader: 4 });
    expect(steppedInReader({ ...opened, palemoOverlay: "new" })).toEqual({ palemoListReader: 4 });
    expect(steppedInReader({ palemoOverlay: "new" })).toEqual({});
    expect(currentIndex({})).toBe(0);
  });
});

describe("revealOffset", () => {
  const view = { top: 100, bottom: 300 };

  test("moves only as far as needed", () => {
    expect(revealOffset(view, { top: 150, bottom: 210 })).toBe(0);
    expect(revealOffset(view, { top: 60, bottom: 120 })).toBe(-40);
    expect(revealOffset(view, { top: 280, bottom: 340 })).toBe(40);
  });

  test("a row taller than the list shows its top", () => {
    expect(revealOffset(view, { top: 150, bottom: 500 })).toBe(50);
  });
});

describe("prefetch gate", () => {
  test("asks once per row while the answer is fresh", () => {
    const may = createPrefetchGate({ perWindow: 5, windowMs: 100, freshMs: 1000 });
    expect(may("a", 0)).toBe(true);
    expect(may("a", 500)).toBe(false);
    expect(may("a", 1000)).toBe(true);
  });

  test("limits how many rows are asked for in a window", () => {
    const may = createPrefetchGate({ perWindow: 2, windowMs: 100, freshMs: 1000 });
    expect([may("a", 0), may("b", 10), may("c", 20)]).toEqual([true, true, false]);
    expect(may("c", 101)).toBe(true);
  });
});

describe("list memory", () => {
  test("keeps position and folds per list and forgets the oldest", () => {
    rememberList("first", { top: 120 });
    rememberList("first", { folds: { late: true } });
    expect(recallList("first")).toEqual({ top: 120, folds: { late: true }, revealed: null });
    for (let i = 0; i < 40; i += 1) rememberList(`list-${i}`, { top: i });
    expect(recallList("first").top).toBe(0);
    expect(recallList("list-39").top).toBe(39);
  });

  test("wanted focus is used once and only for its row", () => {
    wantFocus("a", "row");
    expect(takeWantedFocus("b")).toBeNull();
    expect(takeWantedFocus("a")).toBeNull();
    wantFocus("a", "reader");
    expect(takeWantedFocus("a")).toBe("reader");
  });

  test("a closed reader is remembered only for the same list and a short time", () => {
    noteLeftReader("tasks", "a", 0);
    expect(takeLeftReader("reviews", 10)).toBeNull();
    noteLeftReader("tasks", "a", 0);
    expect(takeLeftReader("tasks", 10)).toBe("a");
    noteLeftReader("tasks", "a", 0);
    expect(takeLeftReader("tasks", 5000)).toBeNull();
  });
});
