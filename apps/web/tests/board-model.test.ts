import { describe, expect, test } from "bun:test";

import type { TaskStatus } from "../src/api/generated/model/taskStatus";
import {
  appendToPages,
  archiveParams,
  boardLanes,
  canArchive,
  columnProblems,
  edgeScrollDelta,
  insertAt,
  laneCountText,
  laneOf,
  laneParams,
  moveBody,
  placementAt,
  planLaneMove,
  planMove,
  quickAddTarget,
  standardLanes,
  withSessionCards,
  type BoardLane,
} from "../src/features/tasks/board/board-model";

const task = (
  status: TaskStatus,
  targets: TaskStatus[],
  over: {
    can_move?: boolean;
    can_archive?: boolean;
    review_required?: boolean;
    assignee_id?: string | null;
  } = {},
) => ({
  status,
  review_required: over.review_required ?? false,
  assignee_id: over.assignee_id === undefined ? "u1" : over.assignee_id,
  permissions: {
    can_edit: true,
    can_change_status: true,
    can_submit: true,
    can_delete: false,
    can_track_time: true,
    can_set_reviewers: false,
    can_change_review_required: false,
    can_move: over.can_move ?? true,
    can_label: true,
    can_archive: over.can_archive ?? true,
    move_targets: targets,
  },
});

describe("planMove", () => {
  test("same column is a no-op", () => {
    expect(planMove(task("todo", ["in_progress"]), "todo")).toEqual({ kind: "none" });
  });

  test("targets listed by the server move directly", () => {
    const t = task("todo", ["in_progress", "review", "done"]);
    expect(planMove(t, "done")).toEqual({ kind: "move", status: "done", submit: false });
    expect(planMove(t, "review")).toEqual({ kind: "move", status: "review", submit: true });
    expect(planMove(task("done", ["todo", "in_progress"]), "todo")).toEqual({
      kind: "move",
      status: "todo",
      submit: false,
    });
  });

  test("every column accepts the card when the server lists it", () => {
    const all: TaskStatus[] = ["todo", "in_progress", "review", "done", "rejected"];
    for (const from of all) {
      const t = task(
        from,
        all.filter((s) => s !== from),
        { review_required: true, assignee_id: null },
      );
      for (const to of all) {
        if (to === from) continue;
        expect(planMove(t, to)).toEqual({ kind: "move", status: to, submit: to === "review" });
      }
    }
  });

  test("a reviewer without move rights decides from the status control", () => {
    const t = task("review", [], { can_move: false });
    expect(planMove(t, "done")).toEqual({ kind: "decide", decision: "approve" });
    expect(planMove(t, "rejected")).toEqual({ kind: "decide", decision: "reject" });
    expect(planMove(t, "todo")).toEqual({ kind: "refuse", reason: "no_permission" });
  });

  test("without permission nothing moves", () => {
    expect(planMove(task("todo", [], { can_move: false }), "in_progress")).toEqual({
      kind: "refuse",
      reason: "no_permission",
    });
  });
});

describe("placement", () => {
  const ids = ["a", "b", "c", "d"];

  test("placementAt skips the moving card", () => {
    expect(placementAt(ids, "d", 1)).toEqual({ after_id: "a", before_id: "b" });
    expect(placementAt(ids, "a", 0)).toEqual({ before_id: "b" });
    expect(placementAt(ids, "a", 4)).toEqual({ after_id: "d" });
    expect(placementAt([], "x", 0)).toEqual({});
    expect(placementAt(["x"], "y", 1)).toEqual({ after_id: "x" });
  });

  test("insertAt places the card by its neighbours", () => {
    const items = ids.map((id) => ({ id }));
    expect(insertAt(items, { id: "d" }, { after_id: "a" }).map((x) => x.id)).toEqual([
      "a",
      "d",
      "b",
      "c",
    ]);
    expect(insertAt(items, { id: "x" }, { before_id: "c" }).map((x) => x.id)).toEqual([
      "a",
      "b",
      "x",
      "c",
      "d",
    ]);
    expect(insertAt(items, { id: "x" }, {}).map((x) => x.id)).toEqual(["x", "a", "b", "c", "d"]);
  });
});

const custom = [
  { id: "c-backlog", name: "Backlog", category: "todo" as const },
  { id: "c-next", name: "Next", category: "todo" as const },
  { id: "c-doing", name: "Doing", category: "in_progress" as const },
  { id: "c-check", name: "Check", category: "review" as const },
  { id: "c-shipped", name: "Shipped", category: "done" as const },
];

const lanesOf = (showRejected = false) => boardLanes(custom, showRejected);
const lane = (key: string, lanes: readonly BoardLane[] = lanesOf()) => {
  const found = lanes.find((l) => l.key === key);
  if (!found) throw new Error(key);
  return found;
};

describe("board lanes", () => {
  test("standard columns when the board is not customized", () => {
    const standard = standardLanes(false).map((l) => l.key);
    expect(standard).toEqual(["backlog", "todo", "in_progress", "review", "blocked", "done"]);
    expect(boardLanes(null, false).map((l) => l.key)).toEqual(standard);
    expect(
      boardLanes([{ id: null, name: "To do", category: "todo" }], true).map((l) => l.key),
    ).toEqual([...standard, "rejected"]);
  });

  test("custom columns keep their order between the standard columns", () => {
    expect(lanesOf().map((l) => l.key)).toEqual([
      "backlog",
      "c-backlog",
      "c-next",
      "c-doing",
      "c-check",
      "blocked",
      "c-shipped",
    ]);
    expect(
      boardLanes(
        [
          { id: "a", name: "A", category: "todo" },
          { id: "b", name: "B", category: "done" },
          { id: "c", name: "C", category: "review" },
          { id: "d", name: "D", category: "done" },
        ],
        true,
      ).map((l) => l.key),
    ).toEqual(["backlog", "a", "blocked", "b", "c", "d", "rejected"]);
    expect(lanesOf(true).at(-1)).toEqual({
      key: "rejected",
      status: "rejected",
      columnId: null,
      name: null,
    });
  });

  test("laneOf falls back to the first column of the category", () => {
    const lanes = lanesOf();
    expect(laneOf({ status: "todo", board_column_id: "c-next" }, lanes)?.key).toBe("c-next");
    expect(laneOf({ status: "todo", board_column_id: null }, lanes)?.key).toBe("c-backlog");
    expect(laneOf({ status: "backlog", board_column_id: null }, lanes)?.key).toBe("backlog");
    expect(laneOf({ status: "blocked", board_column_id: null }, lanes)?.key).toBe("blocked");
  });
});

describe("column moves", () => {
  test("columns of the same category accept a reorder-like move", () => {
    const t = task("todo", ["in_progress", "review", "done"]);
    expect(planLaneMove(t, lane("c-backlog"), lane("c-next"))).toEqual({
      kind: "move",
      status: "todo",
      submit: false,
    });
    expect(
      planLaneMove(task("todo", [], { can_move: false }), lane("c-backlog"), lane("c-next")),
    ).toEqual({ kind: "refuse", reason: "no_permission" });
  });

  test("moveBody sends column_id for custom columns and status otherwise", () => {
    expect(moveBody(lane("c-backlog"), lane("c-doing"), { before_id: "a" })).toEqual({
      column_id: "c-doing",
      before_id: "a",
    });
    const lanes = standardLanes(false);
    expect(moveBody(lane("todo", lanes), lane("done", lanes), {})).toEqual({ status: "done" });
    expect(moveBody(lane("todo", lanes), lane("todo", lanes), { after_id: "a" })).toEqual({
      after_id: "a",
    });
    expect(moveBody(lane("todo", lanes), lane("todo", lanes), {})).toEqual({ before_id: null });
  });
});

describe("column queries", () => {
  test("custom columns query by column, closed columns hide archived cards", () => {
    expect(
      laneParams({ division_id: "d", project_id: "p" }, lane("c-shipped"), { label: "l1" }),
    ).toEqual({
      division_id: "d",
      project_id: "p",
      label_id: "l1",
      board_column_id: "c-shipped",
      archived: false,
      sort: "board",
      limit: 50,
    });
    expect(laneParams({ division_id: "d" }, lane("todo", standardLanes(false)))).toEqual({
      division_id: "d",
      status: ["todo"],
      open: true,
      sort: "board",
      limit: 50,
    });
    const division = { division_id: "d" };
    expect(laneParams(division, lane("rejected", standardLanes(true))).archived).toBe(false);
    expect(laneParams(division, lane("rejected", standardLanes(true))).open).toBeUndefined();
    expect(laneParams(division, lane("review", standardLanes(false))).open).toBe(true);
    expect(laneParams(division, lane("backlog", standardLanes(false))).open).toBe(true);
    expect(laneParams(division, lane("blocked", standardLanes(false))).status).toEqual(["blocked"]);
    expect(archiveParams({ division_id: "d", assignee_id: "u" })).toEqual({
      division_id: "d",
      assignee_id: "u",
      archived: true,
      sort: "board",
      limit: 50,
    });
  });
});

describe("quick add", () => {
  const lanes = standardLanes(true);

  test("every column takes new cards with its status or column", () => {
    for (const status of [
      "backlog",
      "todo",
      "in_progress",
      "review",
      "blocked",
      "done",
      "rejected",
    ] as const) {
      expect(quickAddTarget(lane(status, lanes))).toEqual({ status });
    }
    expect(quickAddTarget(lane("c-next"))).toEqual({ board_column_id: "c-next" });
    expect(quickAddTarget(lane("c-check"))).toEqual({ board_column_id: "c-check" });
    expect(quickAddTarget(lane("blocked"))).toEqual({ status: "blocked" });
  });

  test("appendToPages puts the card at the end of the last loaded page", () => {
    const data = { pages: [{ items: [{ id: "a" }, { id: "x" }] }, { items: [{ id: "b" }] }] };
    expect(appendToPages(data, { id: "x" })?.pages.map((p) => p.items.map((i) => i.id))).toEqual([
      ["a"],
      ["b", "x"],
    ]);
    expect(appendToPages(undefined, { id: "x" })).toBeUndefined();
  });

  test("withSessionCards keeps added cards visible without duplicates", () => {
    const loaded = [{ id: "a" }, { id: "b" }];
    expect(withSessionCards(loaded, [])).toBe(loaded);
    expect(withSessionCards(loaded, [{ id: "b" }])).toBe(loaded);
    expect(withSessionCards(loaded, [{ id: "b" }, { id: "c" }]).map((x) => x.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("archive", () => {
  const archivable = (
    status: TaskStatus,
    can_archive = true,
    archived_at: string | null = null,
  ) => ({
    ...task(status, [], { can_move: !can_archive, can_archive }),
    archived_at,
  });

  test("only archivable done or rejected cards that are not archived", () => {
    expect(canArchive(archivable("done"))).toBe(true);
    expect(canArchive(archivable("rejected"))).toBe(true);
    expect(canArchive(archivable("in_progress"))).toBe(false);
    expect(canArchive(archivable("done", false))).toBe(false);
    expect(canArchive(archivable("done", true, "2026-12-01T00:00:00Z"))).toBe(false);
  });
});

describe("columnProblems", () => {
  test("mirrors the API rules", () => {
    expect(columnProblems(custom)).toBeNull();
    expect(columnProblems(custom.filter((c) => c.category !== "review"))?.missing).toEqual([
      "review",
    ]);
    expect(columnProblems([...custom, { name: " ", category: "todo" }])?.badNames).toEqual([5]);
    expect(columnProblems([{ ...custom[0]!, name: "x".repeat(41) }, ...custom])?.badNames).toEqual([
      0,
    ]);
    const many = Array.from({ length: 13 }, (_, i) => ({
      name: `C${i}`,
      category: (["todo", "in_progress", "review", "done"] as const)[i % 4]!,
    }));
    expect(columnProblems(many)?.tooMany).toBe(true);
  });
});

describe("edgeScrollDelta", () => {
  test("scrolls toward the edge the pointer is near", () => {
    expect(edgeScrollDelta(110, 100, 600)).toBeLessThan(0);
    expect(edgeScrollDelta(590, 100, 600)).toBeGreaterThan(0);
    expect(edgeScrollDelta(350, 100, 600)).toBe(0);
  });
});

describe("laneCountText", () => {
  test("a card leaving or joining a partly loaded lane does not change the number", () => {
    expect([49, 50, 51].map((shown) => laneCountText(shown, 1, true))).toEqual([
      "50+",
      "50+",
      "50+",
    ]);
    expect(laneCountText(99, 2, true)).toBe("100+");
  });

  test("a fully loaded lane shows the exact number", () => {
    expect(laneCountText(49, 1, false)).toBe("49");
    expect(laneCountText(0, 1, false)).toBe("0");
  });
});
