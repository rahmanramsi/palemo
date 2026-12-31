import { describe, expect, test } from "bun:test";

import {
  boardLanes,
  mayBeReviewerMove,
  placeInLane,
  reviewerDecision,
  standardLanes,
  uniqueCards,
} from "../src/features/tasks/board/board-model";

const all = { can_decide: true, can_approve: true };

describe("a reviewer's move is a decision", () => {
  test("only out of review and only with the right the server gave", () => {
    expect(reviewerDecision("review", "done", all)).toBe("approve");
    expect(reviewerDecision("review", "in_progress", all)).toBe("request_revision");
    expect(reviewerDecision("review", "rejected", all)).toBe("reject");
    expect(reviewerDecision("todo", "done", all)).toBeNull();
    expect(reviewerDecision("review", "todo", all)).toBeNull();
    expect(reviewerDecision("review", "done", null)).toBeNull();
    expect(reviewerDecision("review", "done", { ...all, can_approve: false })).toBeNull();
    expect(reviewerDecision("review", "rejected", { ...all, can_decide: false })).toBeNull();
  });

  test("the review is only looked up for moves that can decide it", () => {
    expect(mayBeReviewerMove("review", "done")).toBe(true);
    expect(mayBeReviewerMove("review", "blocked")).toBe(false);
    expect(mayBeReviewerMove("in_progress", "done")).toBe(false);
  });
});

test("an approved card keeps the place where it was dropped", () => {
  const done = standardLanes(false).find((lane) => lane.status === "done")!;
  expect(placeInLane(done, { after_id: "a", before_id: "b" })).toEqual({
    after_id: "a",
    before_id: "b",
  });
  expect(placeInLane(done, { before_id: "b" })).toEqual({ before_id: "b" });
  expect(placeInLane(done, {})).toBeNull();
  const custom = boardLanes([{ id: "c1", name: "Shipped", category: "done" }], false);
  const shipped = custom.find((lane) => lane.columnId === "c1")!;
  expect(placeInLane(shipped, {})).toEqual({ column_id: "c1" });
});

test("a card loaded twice is shown once", () => {
  const once = [{ id: "1" }, { id: "2" }];
  expect(uniqueCards(once)).toBe(once);
  expect(uniqueCards([...once, { id: "1" }])).toEqual(once);
});
