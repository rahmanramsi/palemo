import type { ActivityEntry } from "@/api/generated/model/activityEntry";
import type { Review } from "@/api/generated/model/review";
import type { TaskFeedItem } from "@/api/generated/model/taskFeedItem";

function sameEvent(a: TaskFeedItem, b: TaskFeedItem): boolean {
  if (!a.activity || !b.activity) return false;
  return (
    a.activity.action === b.activity.action &&
    a.activity.entity.id === b.activity.entity.id &&
    (a.activity.actor?.id ?? null) === (b.activity.actor?.id ?? null) &&
    a.activity.fields.join() === b.activity.fields.join() &&
    JSON.stringify(a.activity.changes) === JSON.stringify(b.activity.changes)
  );
}

export function oldestFirst(newestFirst: readonly TaskFeedItem[]): TaskFeedItem[] {
  const items: TaskFeedItem[] = [];
  for (const item of newestFirst) {
    const newer = items.at(-1);
    if (newer && sameEvent(newer, item)) {
      items[items.length - 1] = { ...newer, count: newer.count + item.count };
    } else {
      items.push(item);
    }
  }
  return items.reverse();
}

export function feedItemId(item: TaskFeedItem): string {
  return item.comment?.id ?? item.activity?.id ?? item.at;
}

export function submissionNote(
  entry: Pick<ActivityEntry, "action" | "entity">,
  reviews: readonly Pick<Review, "id" | "submit_notes">[],
): string | null {
  if (entry.action !== "review.submit") return null;
  return reviews.find((review) => review.id === entry.entity.id)?.submit_notes || null;
}
