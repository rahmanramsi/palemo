import type { Review } from "@/api/generated/model/review";
import type { TaskComment } from "@/api/generated/model/taskComment";

export const CONVERSATION_HEADING_ID = "task-conversation-heading";

export type ConversationEntry =
  | { kind: "comment"; at: string; comment: TaskComment }
  | { kind: "submission"; at: string; review: Review }
  | { kind: "decision"; at: string; review: Review };

function reviewEntries(review: Review): ConversationEntry[] {
  const submission: ConversationEntry = { kind: "submission", at: review.submitted_at, review };
  if (review.status === "pending" || !review.decided_at) return [submission];
  return [submission, { kind: "decision", at: review.decided_at, review }];
}

export function conversationOf({
  comments,
  reviews,
  hasOlderComments,
}: {
  comments: readonly TaskComment[];
  reviews: readonly Review[];
  hasOlderComments: boolean;
}): ConversationEntry[] {
  const oldest = hasOlderComments ? comments[0]?.created_at : undefined;
  const start = oldest === undefined ? -Infinity : Date.parse(oldest);
  const events = [...reviews]
    .sort((a, b) => a.submission_no - b.submission_no)
    .flatMap(reviewEntries)
    .filter((entry) => Date.parse(entry.at) >= start);
  const said = comments.map((comment): ConversationEntry => ({
    kind: "comment",
    at: comment.created_at,
    comment,
  }));
  return [...said, ...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
