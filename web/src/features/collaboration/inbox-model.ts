import type { NotificationGroup } from "@/api/generated/model/notificationGroup";
import type { NotificationGroupList } from "@/api/generated/model/notificationGroupList";
import type { NotificationState } from "@/api/generated/model/notificationState";
import type { TaskDetail } from "@/api/generated/model/taskDetail";

export type InboxTab = NotificationState | "snoozed";

export const inboxTabs: readonly InboxTab[] = ["active", "snoozed", "archived"];
export const defaultInboxTab: InboxTab = "active";

export function inboxTabKey(userId: string, divisionId: string): string {
  return `palemo-inbox-tab:${userId}:${divisionId}`;
}

export function parseInboxTab(value: string | null): InboxTab {
  return (inboxTabs as readonly string[]).includes(value ?? "")
    ? (value as InboxTab)
    : defaultInboxTab;
}

export type InboxSubjectAction = "read" | "unread" | "archive" | "unarchive";
export type InboxSnoozeAction = "snooze" | "reschedule" | "return" | "cancel_snooze";
export type InboxRowAction = InboxSubjectAction | InboxSnoozeAction | "unfollow_archive";

export type InboxRowFacts = {
  unread: boolean;
  isTask: boolean;
  hasNotifications: boolean;
};

function readToggle(facts: InboxRowFacts): InboxRowAction[] {
  if (!facts.hasNotifications) return [];
  return [facts.unread ? "read" : "unread"];
}

function unfollowAction(tab: InboxTab, facts: InboxRowFacts): InboxRowAction[] {
  return tab !== "archived" && facts.isTask ? ["unfollow_archive"] : [];
}

function snoozeMenuActions(tab: InboxTab, facts: InboxRowFacts): InboxRowAction[] {
  if (tab === "snoozed") return ["reschedule", "return", "cancel_snooze"];
  if (tab === "active" && facts.isTask) return ["snooze"];
  return [];
}

export function inboxMenuActions(tab: InboxTab, facts: InboxRowFacts): InboxRowAction[] {
  return [
    ...readToggle(facts),
    ...snoozeMenuActions(tab, facts),
    tab === "archived" ? "unarchive" : "archive",
    ...unfollowAction(tab, facts),
  ];
}

export type UnfollowChoice = "pending" | "hidden" | "task_only" | "ask_subtasks";

export function unfollowChoice(
  task: Pick<TaskDetail, "assignees" | "subtasks" | "subtasks_next_cursor"> | undefined,
  failed: boolean,
  viewerId: string | undefined,
): UnfollowChoice {
  if (failed || !viewerId) return "hidden";
  if (!task) return "pending";
  if (task.assignees.some((pic) => pic.id === viewerId)) return "hidden";
  return task.subtasks.length > 0 || task.subtasks_next_cursor ? "ask_subtasks" : "task_only";
}

export function snoozeToRestore(until: string | undefined, now = Date.now()): string | null {
  if (!until) return null;
  return Date.parse(until) > now ? until : null;
}

export function notificationStateOf(tab: InboxTab): NotificationState {
  return tab === "archived" ? "archived" : "active";
}

export function listStateOf(queryKey: readonly unknown[]): NotificationState | null {
  const params = queryKey[1];
  if (!params || typeof params !== "object") return null;
  const state = (params as { state?: unknown }).state;
  return state === "archived" ? "archived" : "active";
}

type InfiniteList = { pages: NotificationGroupList[]; pageParams: unknown[] };
export type CachedList = NotificationGroupList | InfiniteList | undefined;

function mapGroups(
  data: CachedList,
  update: (items: NotificationGroup[]) => NotificationGroup[],
): CachedList {
  if (!data) return data;
  if ("pages" in data)
    return { ...data, pages: data.pages.map((page) => ({ ...page, items: update(page.items) })) };
  return { ...data, items: update(data.items) };
}

function mapSubjects(
  data: CachedList,
  subjectIds: ReadonlySet<string>,
  update: (group: NotificationGroup) => NotificationGroup,
): CachedList {
  return mapGroups(data, (items) =>
    items.map((group) => (subjectIds.has(group.subject_id) ? update(group) : group)),
  );
}

export function withSubjectsRead(data: CachedList, subjectIds: ReadonlySet<string>): CachedList {
  return mapSubjects(data, subjectIds, (group) => ({
    ...group,
    unread_count: 0,
    latest: { ...group.latest, read: true },
    returned_from_snooze_at: null,
    snoozed_updates: null,
  }));
}

export function withLatestUnread(data: CachedList, subjectIds: ReadonlySet<string>): CachedList {
  return mapSubjects(data, subjectIds, (group) =>
    group.latest.read
      ? { ...group, unread_count: group.unread_count + 1, latest: { ...group.latest, read: false } }
      : group,
  );
}

export function withoutSubjects(data: CachedList, subjectIds: ReadonlySet<string>): CachedList {
  return mapGroups(data, (items) => items.filter((group) => !subjectIds.has(group.subject_id)));
}

export function inboxCacheUpdate(
  action: InboxSubjectAction,
  subjectIds: ReadonlySet<string>,
): (data: CachedList, state: NotificationState | null) => CachedList {
  switch (action) {
    case "read":
      return (data) => withSubjectsRead(data, subjectIds);
    case "unread":
      return (data) => withLatestUnread(data, subjectIds);
    case "archive":
      return (data, state) => (state === "active" ? withoutSubjects(data, subjectIds) : data);
    case "unarchive":
      return (data, state) => (state === "archived" ? withoutSubjects(data, subjectIds) : data);
  }
}

export function inboxRowTime(
  tab: InboxTab,
  group: Pick<NotificationGroup, "received_at" | "archived_at">,
): string {
  return tab === "archived" && group.archived_at ? group.archived_at : group.received_at;
}

export function rowAfterRemoval(ids: readonly string[], removedId: string): string | null {
  const index = ids.indexOf(removedId);
  if (index === -1) return null;
  return ids[index + 1] ?? null;
}
