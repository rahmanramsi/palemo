import type { Review } from "@/api/generated/model/review";
import type { ReviewQueueItem } from "@/api/generated/model/reviewQueueItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";

export function decidableReview(task: Pick<TaskDetail, "reviews">): Review | null {
  const latest = task.reviews[0];
  return latest?.status === "pending" && latest.permissions?.can_decide === true ? latest : null;
}

export function shownDecision(input: {
  decidable: Review | null;
  held: Review | null;
  lostReviewId: string | null;
}): Review | null {
  if (input.held) return input.held;
  return input.decidable && input.decidable.id !== input.lostReviewId ? input.decidable : null;
}

export type DecisionDraft = { review: Review; notes: string; confirming: boolean };

export function keepDraft(
  drafts: readonly DecisionDraft[],
  draft: DecisionDraft,
): readonly DecisionDraft[] {
  const others = drafts.filter((d) => d.review.id !== draft.review.id);
  const started = draft.confirming || draft.notes.trim() !== "";
  if (!started && others.length === drafts.length) return drafts;
  return started ? [...others, draft] : others;
}

export type LostReason = "decided" | "withdrawn" | "not_decidable";

export type LostDecision = { reviewId: string; reason: LostReason; notes: string };

export function lostDecision(input: {
  reviews: readonly Pick<Review, "id" | "status">[];
  shown: Pick<Review, "id"> | null;
  drafts: readonly DecisionDraft[];
  lostReviewId: string | null;
}): LostDecision | null {
  const draft = input.drafts.findLast((d) => d.review.id !== input.shown?.id);
  const reviewId = draft?.review.id ?? (input.shown ? null : input.lostReviewId);
  if (!reviewId) return null;
  const status = input.reviews.find((r) => r.id === reviewId)?.status;
  const open = status === "pending" && reviewId !== input.lostReviewId;
  return {
    reviewId,
    reason: open ? "not_decidable" : status === "withdrawn" ? "withdrawn" : "decided",
    notes: draft?.notes.trim() ?? "",
  };
}

export function isSubmissionShownAbove(
  task: Pick<TaskDetail, "status" | "revision_requested" | "reviews">,
  review: Pick<Review, "id" | "status">,
): boolean {
  return (
    task.status === "review" &&
    !task.revision_requested &&
    review.status === "pending" &&
    task.reviews[0]?.id === review.id
  );
}

export function closingDecision(
  task: Pick<TaskDetail, "status" | "completed_at" | "reviews">,
): Review | null {
  const latest = task.reviews[0];
  if (!latest?.decided_at) return null;
  if (task.status === "rejected") return latest.status === "rejected" ? latest : null;
  if (task.status !== "done" || latest.status !== "approved" || !task.completed_at) return null;
  return Date.parse(latest.decided_at) === Date.parse(task.completed_at) ? latest : null;
}

export type NotDecidingReason = "own_work" | "not_reviewer";

export function notDecidingReason(
  task: Pick<TaskDetail, "assignees">,
  review: Pick<Review, "status" | "submitted_by" | "permissions">,
  viewer: { id: string; reviewsTasks: boolean } | null,
): NotDecidingReason | null {
  if (!viewer?.reviewsTasks || review.status !== "pending") return null;
  if (review.permissions?.can_decide === true) return null;
  const own =
    review.submitted_by.id === viewer.id ||
    task.assignees.some((person) => person.id === viewer.id);
  return own ? "own_work" : "not_reviewer";
}

export function nextInQueue(
  items: readonly Pick<ReviewQueueItem, "id" | "task_id">[],
  decidedReviewId: string,
  pendingCount: number | undefined,
): { nextTaskId: string | null; remaining: number } {
  const rest = items.filter((item) => item.id !== decidedReviewId);
  const remaining =
    pendingCount !== undefined && pendingCount >= rest.length ? pendingCount : rest.length;
  return { nextTaskId: rest[0]?.task_id ?? null, remaining };
}
