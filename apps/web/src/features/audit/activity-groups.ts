import type { ActivityChange } from "@/api/generated/model/activityChange";
import type { ActivityEntry } from "@/api/generated/model/activityEntry";

export const FREE_TEXT_CHANGE_FIELDS = new Set(["status_reason"]);

export type ActivityGroup = { first: ActivityEntry; all: ActivityEntry; count: number };

const KNOWLEDGE_LINK = /^knowledge_link\.(create|delete)$/u;

export function linkedKnowledge(entry: ActivityEntry): { id: string; name: string | null } | null {
  const match = KNOWLEDGE_LINK.exec(entry.action);
  if (!match) return null;
  const change = entry.changes.find((c) => c.field === "knowledge_id");
  if (!change) return null;
  const create = match[1] === "create";
  const id = create ? change.after : change.before;
  if (typeof id !== "string") return null;
  return { id, name: create ? change.after_name : change.before_name };
}

const hasFreeText = (entry: ActivityEntry) =>
  entry.changes.some((change) => FREE_TEXT_CHANGE_FIELDS.has(change.field));

function belongTogether(newer: ActivityEntry, older: ActivityEntry): boolean {
  return (
    newer.action === older.action &&
    newer.entity.id === older.entity.id &&
    (newer.actor?.id ?? null) === (older.actor?.id ?? null) &&
    linkedKnowledge(newer)?.id === linkedKnowledge(older)?.id &&
    newer.checkin === null &&
    older.checkin === null &&
    !hasFreeText(newer) &&
    !hasFreeText(older)
  );
}

function fromOlderToNewer(older: ActivityChange, newer: ActivityChange): ActivityChange {
  return {
    ...newer,
    before: older.before,
    before_name: older.before_name,
    before_people: older.before_people ?? null,
  };
}

function withOlder(newer: ActivityEntry, older: ActivityEntry): ActivityEntry {
  const changes = new Map(newer.changes.map((change) => [change.field, change]));
  for (const change of older.changes) {
    const later = changes.get(change.field);
    changes.set(change.field, later ? fromOlderToNewer(change, later) : change);
  }
  return {
    ...newer,
    fields: [...new Set([...newer.fields, ...older.fields])],
    changes: [...changes.values()],
  };
}

export function groupEntries(entries: readonly ActivityEntry[]): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last && belongTogether(last.first, entry)) {
      last.count += 1;
      last.all = withOlder(last.all, entry);
    } else {
      groups.push({ first: entry, all: entry, count: 1 });
    }
  }
  return groups;
}
