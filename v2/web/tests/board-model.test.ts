import { describe, expect, test } from "bun:test";

import type { TaskStatus } from "../src/api/generated/model/taskStatus";
import {
  appendToPages,
  archiveParams,
  boardLanes,
  canArchive,
  columnProblems,
  insertAt,
  laneOf,
  laneParams,
  laneTargets,
  moveBody,
  placementAt,
  planLaneMove,
  planMove,
  quickAddTarget,
  reorderMoves,
  reviewMarkKind,
  samePlace,
  standardLanes,
  withSessionCards,
  type BoardLane,
  type ReviewMarkTask,
} from "../src/features/tasks/board/board-model";

const task = (
  status: TaskStatus,
  targets: TaskStatus[],
  over: { can_move?: boolean; review_required?: boolean; assignee_id?: string | null } = {},
) => ({
  status,
  review_required: over.review_required ?? false,
  assignee_id: over.assignee_id === undefined ? "u1" : over.assignee_id,
  permissions: {
    can_edit: true,
    can_change_status: true,
    can_submit: true,
    can_delete: false,
    can_manage_checklist: true,
    can_track_time: true,
    can_link_knowledge: false,
    can_set_reviewers: false,
    can_change_review_required: false,
    can_move: over.can_move ?? true,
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

  test("a reviewer without move rights decides by dropping", () => {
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

describe("review marks", () => {
  const mark = (over: Partial<ReviewMarkTask>) =>
    reviewMarkKind({
      status: "in_progress",
      review_required: false,
      revision_requested: false,
      awaiting_approval: false,
      ...over,
    });

  test("revision request and requested review show as text; missing approval shows nothing", () => {
    expect(mark({ revision_requested: true, review_required: true })).toBe("revision");
    expect(mark({ status: "done", review_required: true, awaiting_approval: true })).toBeNull();
    expect(mark({ review_required: true })).toBe("requested");
    expect(mark({ status: "done", review_required: true })).toBeNull();
    expect(mark({ status: "review", review_required: true })).toBeNull();
    expect(mark({})).toBeNull();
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

  test("samePlace detects drops that change nothing", () => {
    expect(samePlace(ids, "b", placementAt(ids, "b", 1))).toBe(true);
    expect(samePlace(ids, "b", placementAt(ids, "b", 2))).toBe(true);
    expect(samePlace(ids, "b", placementAt(ids, "b", 3))).toBe(false);
  });

  test("reorderMoves offers up, down, top and bottom", () => {
    expect(reorderMoves(ids, "a")).toEqual({
      down: { after_id: "b", before_id: "c" },
      bottom: { after_id: "d" },
    });
    expect(reorderMoves(ids, "c")).toEqual({
      up: { after_id: "a", before_id: "b" },
      top: { before_id: "a" },
      down: { after_id: "d" },
      bottom: { after_id: "d" },
    });
    expect(reorderMoves(["a"], "a")).toEqual({});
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
    expect(standard).toEqual(["todo", "in_progress", "review", "done"]);
    expect(boardLanes(null, false).map((l) => l.key)).toEqual(standard);
    expect(
      boardLanes([{ id: null, name: "To do", category: "todo" }], true).map((l) => l.key),
    ).toEqual([...standard, "rejected"]);
  });

  test("custom columns keep their order", () => {
    expect(lanesOf().map((l) => l.key)).toEqual([
      "c-backlog",
      "c-next",
      "c-doing",
      "c-check",
      "c-shipped",
    ]);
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

  test("targets follow the column category and move_targets", () => {
    const t = task("todo", ["in_progress", "review", "done", "rejected"], {
      review_required: true,
    });
    expect(laneTargets(t, lane("c-backlog"), lanesOf(true)).map((l) => l.key)).toEqual([
      "c-next",
      "c-doing",
      "c-check",
      "c-shipped",
      "rejected",
    ]);
    const inReview = task("review", [], { can_move: false });
    expect(laneTargets(inReview, lane("c-check"), lanesOf(true)).map((l) => l.key)).toEqual([
      "c-shipped",
      "rejected",
    ]);
  });

  test("standard board targets match the status columns", () => {
    const lanes = standardLanes(false);
    const t = task("todo", ["in_progress", "review", "done"]);
    expect(laneTargets(t, lane("todo", lanes), lanes).map((l) => l.key)).toEqual([
      "in_progress",
      "review",
      "done",
    ]);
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
    expect(laneParams({ project_id: "p" }, lane("c-shipped"), { label: "l1" })).toEqual({
      project_id: "p",
      label_id: "l1",
      board_column_id: "c-shipped",
      archived: false,
      sort: "board",
      limit: 50,
    });
    expect(laneParams({ division_id: "d" }, lane("todo", standardLanes(false)))).toEqual({
      division_id: "d",
      status: "todo",
      open: true,
      sort: "board",
      limit: 50,
    });
    expect(laneParams({}, lane("rejected", standardLanes(true))).archived).toBe(false);
    expect(laneParams({}, lane("rejected", standardLanes(true))).open).toBeUndefined();
    expect(laneParams({}, lane("review", standardLanes(false))).open).toBe(true);
    expect(archiveParams({ assignee_id: "u" })).toEqual({
      assignee_id: "u",
      archived: true,
      sort: "board",
      limit: 50,
    });
  });
});

describe("quick add", () => {
  const lanes = standardLanes(true);

  test("only to do, in progress and done columns take new cards", () => {
    expect(quickAddTarget(lane("todo", lanes))).toEqual({ status: "todo" });
    expect(quickAddTarget(lane("in_progress", lanes))).toEqual({ status: "in_progress" });
    expect(quickAddTarget(lane("done", lanes))).toEqual({ status: "done" });
    expect(quickAddTarget(lane("review", lanes))).toBeNull();
    expect(quickAddTarget(lane("rejected", lanes))).toBeNull();
    expect(quickAddTarget(lane("c-next"))).toEqual({ board_column_id: "c-next" });
    expect(quickAddTarget(lane("c-check"))).toBeNull();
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
  const archivable = (status: TaskStatus, can_move = true, archived_at: string | null = null) => ({
    ...task(status, [], { can_move }),
    archived_at,
  });

  test("only movable done or rejected cards that are not archived", () => {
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
