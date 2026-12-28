import { describe, expect, test } from "bun:test";

import type { Review } from "../src/api/generated/model/review";
import {
  decidableReview,
  isSubmissionShownAbove,
  keepDraft,
  lostDecision,
  nextInQueue,
  notDecidingReason,
  shownDecision,
} from "../src/features/reviews/decision-model";

const review = (over: Partial<Review> = {}): Review => ({
  id: "r1",
  task_id: "t1",
  submission_no: 1,
  status: "pending",
  reviewer_scope: "supervisors",
  submitted_by: { id: "staff", name: "Staff" },
  submitted_at: "2026-12-01T00:00:00Z",
  submit_notes: null,
  decided_by: null,
  decided_at: null,
  decision_notes: null,
  permissions: { can_decide: true, can_approve: true },
  ...over,
});
const pic = { id: "staff", name: "Staff", is_primary: true };

describe("decidableReview", () => {
  test("the latest pending review the viewer may decide", () => {
    expect(decidableReview({ reviews: [review()] })?.id).toBe("r1");
  });

  test("still decidable when only approving is closed", () => {
    const closedYear = review({ permissions: { can_decide: true, can_approve: false } });
    expect(decidableReview({ reviews: [closedYear] })?.id).toBe("r1");
  });

  test("nothing without permission, without a pending review, or for an older review", () => {
    const denied = { can_decide: false, can_approve: false };
    expect(decidableReview({ reviews: [] })).toBeNull();
    expect(decidableReview({ reviews: [review({ permissions: denied })] })).toBeNull();
    expect(decidableReview({ reviews: [review({ status: "approved" })] })).toBeNull();
    expect(
      decidableReview({ reviews: [review({ id: "r2", status: "withdrawn" }), review()] }),
    ).toBeNull();
  });
});

describe("shownDecision", () => {
  test("keeps the review while its decision is saved", () => {
    expect(shownDecision({ decidable: null, held: review(), lostReviewId: null })?.id).toBe("r1");
  });

  test("hides a review someone else decided, but not the next submission", () => {
    expect(shownDecision({ decidable: review(), held: null, lostReviewId: "r1" })).toBeNull();
    expect(
      shownDecision({ decidable: review({ id: "r2" }), held: null, lostReviewId: "r1" })?.id,
    ).toBe("r2");
  });
});

describe("lostDecision", () => {
  const draft = (notes: string, confirming = false) => ({ review: review(), notes, confirming });
  const lose = (over: Partial<Parameters<typeof lostDecision>[0]>) =>
    lostDecision({ reviews: [], shown: null, drafts: [], lostReviewId: null, ...over });

  test("a typed note stays readable when someone else decides", () => {
    const decided = [review({ status: "approved" })];
    expect(lose({ reviews: decided, drafts: [draft(" Check page 2 ")] })).toEqual({
      reviewId: "r1",
      reason: "decided",
      notes: "Check page 2",
    });
    expect(lose({ reviews: decided })).toBeNull();
  });

  test("names why the review can no longer be decided", () => {
    const drafts = [draft("Note")];
    expect(lose({ reviews: [review()], drafts })?.reason).toBe("not_decidable");
    expect(lose({ reviews: [review({ status: "withdrawn" })], drafts })?.reason).toBe("withdrawn");
    expect(lose({ reviews: [review()], drafts, lostReviewId: "r1" })?.reason).toBe("decided");
  });

  test("nothing is lost while the form is shown, and an open confirmation counts", () => {
    expect(lose({ reviews: [review()], shown: review(), drafts: [draft("Note")] })).toBeNull();
    expect(lose({ reviews: [], drafts: [draft("", true)] })?.notes).toBe("");
    expect(lose({ lostReviewId: "r1" })?.reason).toBe("decided");
  });

  test("the note stays next to the form of the next submission", () => {
    const next = review({ id: "r2" });
    expect(lose({ reviews: [next], shown: next, drafts: [draft("Note")] })?.notes).toBe("Note");
    expect(lose({ reviews: [next], shown: next, lostReviewId: "r1" })).toBeNull();
  });

  test("keepDraft drops emptied notes and keeps other reviews", () => {
    const kept = keepDraft([draft("Note")], { ...draft("Next"), review: review({ id: "r2" }) });
    expect(kept.map((d) => d.notes)).toEqual(["Note", "Next"]);
    expect(keepDraft(kept, draft(" ")).map((d) => d.notes)).toEqual(["Next"]);
    expect(keepDraft(kept, { ...draft(""), review: review({ id: "r3" }) })).toBe(kept);
  });
});

describe("notDecidingReason", () => {
  const denied = review({ permissions: { can_decide: false, can_approve: false } });
  const task = { assignees: [pic] };

  test("own work for the submitter and for every PIC", () => {
    expect(notDecidingReason(task, denied, { id: "staff", reviewsTasks: true })).toBe("own_work");
    expect(
      notDecidingReason(
        { assignees: [pic, { id: "helper", name: "H", is_primary: false }] },
        denied,
        {
          id: "helper",
          reviewsTasks: true,
        },
      ),
    ).toBe("own_work");
  });

  test("not a reviewer for someone who reviews other tasks", () => {
    expect(notDecidingReason(task, denied, { id: "boss", reviewsTasks: true })).toBe(
      "not_reviewer",
    );
  });

  test("silent for people without reviews, decided reviews and deciders", () => {
    expect(notDecidingReason(task, denied, { id: "staff", reviewsTasks: false })).toBeNull();
    expect(notDecidingReason(task, denied, null)).toBeNull();
    expect(notDecidingReason(task, review(), { id: "boss", reviewsTasks: true })).toBeNull();
    expect(
      notDecidingReason(
        task,
        { ...denied, status: "approved" },
        { id: "boss", reviewsTasks: true },
      ),
    ).toBeNull();
  });
});

describe("isSubmissionShownAbove", () => {
  const task = { status: "review" as const, revision_requested: false, reviews: [review()] };

  test("the running submission is already named above the history", () => {
    expect(isSubmissionShownAbove(task, review())).toBe(true);
  });

  test("decided rounds, older rounds and work awaiting approval stay complete", () => {
    expect(isSubmissionShownAbove(task, review({ status: "approved" }))).toBe(false);
    expect(isSubmissionShownAbove(task, review({ id: "r0" }))).toBe(false);
    expect(isSubmissionShownAbove({ ...task, status: "done" }, review())).toBe(false);
    expect(isSubmissionShownAbove({ ...task, revision_requested: true }, review())).toBe(false);
  });
});

describe("nextInQueue", () => {
  const items = [
    { id: "r1", task_id: "t1" },
    { id: "r2", task_id: "t2" },
    { id: "r3", task_id: "t3" },
  ];

  test("opens the task of the next review, skipping the decided one", () => {
    expect(nextInQueue(items, "r1", 2)).toEqual({ nextTaskId: "t2", remaining: 2 });
    expect(nextInQueue(items, "r9", 80)).toEqual({ nextTaskId: "t1", remaining: 80 });
  });

  test("counts the list when the total is unknown or older", () => {
    expect(nextInQueue(items, "r1", undefined).remaining).toBe(2);
    expect(nextInQueue(items, "r1", 0).remaining).toBe(2);
  });

  test("an empty queue has no next task", () => {
    expect(nextInQueue([items[0]!], "r1", 0)).toEqual({ nextTaskId: null, remaining: 0 });
  });
});
