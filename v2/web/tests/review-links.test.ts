import { describe, expect, test } from "bun:test";

import {
  isRecentRedirectRoute,
  recentPageOf,
  recordOfRecentPage,
} from "../src/app/shell/recent-pages/model";
import { auditLinkTarget } from "../src/features/audit/components/audit-cells";

const review = "00000000-0000-4000-8000-000000000001";
const task = "00000000-0000-4000-8000-000000000002";

describe("recently opened reviews", () => {
  test("an old review entry still reads and names its review", () => {
    const page = recentPageOf("/_app/reviews/$reviewId", { reviewId: review }, undefined, 1);
    expect(page).not.toBeNull();
    expect(recordOfRecentPage(page!, null)).toEqual({ kind: "review", id: review });
  });

  test("only the review address is a redirect that is not remembered", () => {
    expect(isRecentRedirectRoute("/_app/reviews/$reviewId")).toBe(true);
    expect(isRecentRedirectRoute("/_app/reviews/")).toBe(false);
    expect(isRecentRedirectRoute("/_app/tasks/$taskId")).toBe(false);
  });
});

describe("audit link of a review", () => {
  const event = { entity_type: "review" as const, entity_id: review, before: null };

  test("leads to the task when the event names it", () => {
    expect(auditLinkTarget({ ...event, after: { task_id: task } })).toEqual({
      type: "task",
      id: task,
    });
  });

  test("keeps the review address without a task", () => {
    expect(auditLinkTarget({ ...event, after: { status: "approved" } })).toEqual({
      type: "review",
      id: review,
    });
  });
});
