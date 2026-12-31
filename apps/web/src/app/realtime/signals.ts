import type { Me } from "@/api/generated/model/me";

export type Signal =
  | { kind: "task"; id: string }
  | { kind: "comments"; id: string }
  | { kind: "attachments"; id: string }
  | { kind: "board"; id: string }
  | { kind: "knowledge"; id: string }
  | { kind: "knowledge-comments"; id: string }
  | { kind: "inbox" }
  | { kind: "resync" }
  | { kind: "poll" };

export const streamEvents = [
  "task.changed",
  "task.comments",
  "task.attachments",
  "board.changed",
  "knowledge.changed",
  "knowledge.comments",
  "inbox.changed",
  "resync",
] as const;

export type StreamEvent = (typeof streamEvents)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const API = "/api/v1";
const ME = `${API}/me`;
const NOTIFICATIONS = `${API}/me/notifications`;
const SNOOZES = `${API}/me/snoozes`;
const TASKS = `${API}/tasks`;
const KNOWLEDGE = `${API}/knowledge`;
const KNOWLEDGE_LISTS = new Set([
  KNOWLEDGE,
  `${API}/me/shared-knowledge`,
  `${API}/me/recent-knowledge`,
]);
const LIVE_PREFIXES = [
  TASKS,
  NOTIFICATIONS,
  SNOOZES,
  `${API}/me/reviews`,
  KNOWLEDGE,
  `${API}/me/shared-knowledge`,
  `${API}/me/recent-knowledge`,
];
const REVIEWS = `${API}/me/reviews`;
const PROJECTS = `${API}/projects`;
const PEOPLE = `${API}/people`;
const PINS = `${API}/me/pins`;

function idOf(data: string): string | null {
  try {
    const value: unknown = JSON.parse(data);
    if (typeof value !== "object" || value === null) return null;
    const id = (value as { id?: unknown }).id;
    return typeof id === "string" && UUID.test(id) ? id.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function parseSignal(event: string, data: string): Signal | null {
  switch (event) {
    case "inbox.changed":
      return { kind: "inbox" };
    case "resync":
      return { kind: "resync" };
    case "task.changed":
    case "task.comments":
    case "task.attachments":
    case "board.changed":
    case "knowledge.changed":
    case "knowledge.comments": {
      const id = idOf(data);
      if (!id) return null;
      if (event === "task.changed") return { kind: "task", id };
      if (event === "task.comments") return { kind: "comments", id };
      if (event === "task.attachments") return { kind: "attachments", id };
      if (event === "knowledge.changed") return { kind: "knowledge", id };
      if (event === "knowledge.comments") return { kind: "knowledge-comments", id };
      return { kind: "board", id };
    }
    default:
      return null;
  }
}

export type Batch = {
  all: boolean;
  live: boolean;
  inbox: boolean;
  tasks: Set<string>;
  comments: Set<string>;
  attachments: Set<string>;
  boards: Set<string>;
  knowledge: Set<string>;
  knowledgeComments: Set<string>;
};

export function emptyBatch(): Batch {
  return {
    all: false,
    live: false,
    inbox: false,
    tasks: new Set(),
    comments: new Set(),
    attachments: new Set(),
    boards: new Set(),
    knowledge: new Set(),
    knowledgeComments: new Set(),
  };
}

export function isEmptyBatch(batch: Batch): boolean {
  return (
    !batch.all &&
    !batch.live &&
    !batch.inbox &&
    batch.tasks.size === 0 &&
    batch.comments.size === 0 &&
    batch.attachments.size === 0 &&
    batch.boards.size === 0 &&
    batch.knowledge.size === 0 &&
    batch.knowledgeComments.size === 0
  );
}

export function addSignal(batch: Batch, signal: Signal): void {
  switch (signal.kind) {
    case "resync":
      batch.all = true;
      return;
    case "poll":
      batch.live = true;
      return;
    case "inbox":
      batch.inbox = true;
      return;
    case "task":
      batch.tasks.add(signal.id);
      return;
    case "comments":
      batch.comments.add(signal.id);
      return;
    case "attachments":
      batch.attachments.add(signal.id);
      return;
    case "board":
      batch.boards.add(signal.id);
      return;
    case "knowledge":
      batch.knowledge.add(signal.id);
      return;
    case "knowledge-comments":
      batch.knowledgeComments.add(signal.id);
  }
}

function pathOf(queryKey: readonly unknown[]): string | null {
  const head = queryKey[0];
  return typeof head === "string" ? head : null;
}

function paramsOf(queryKey: readonly unknown[]): Record<string, unknown> {
  const params = queryKey[1];
  return typeof params === "object" && params !== null ? (params as Record<string, unknown>) : {};
}

function showsUnreadMark(queryKey: readonly unknown[]): boolean {
  return pathOf(queryKey) === REVIEWS;
}

export function showsProjectCounts(queryKey: readonly unknown[]): boolean {
  const path = pathOf(queryKey);
  if (path === PROJECTS) return paramsOf(queryKey)["fields"] === "compact";
  return (
    path !== null && path.startsWith(`${PROJECTS}/`) && UUID.test(path.slice(PROJECTS.length + 1))
  );
}

export function showsReviewCounts(queryKey: readonly unknown[]): boolean {
  const path = pathOf(queryKey);
  return path === ME || path === `${NOTIFICATIONS}/unread-count`;
}

export function countsReviews(me: Me | undefined): boolean {
  if (!me) return false;
  return (
    me.tenant_role !== null ||
    me.pending_reviews_count > 0 ||
    me.memberships.some(({ role }) => role === "supervisor")
  );
}

export function showsPins(queryKey: readonly unknown[]): boolean {
  return pathOf(queryKey) === PINS;
}

export function pinsAnyOf(data: unknown, tasks: ReadonlySet<string>): boolean {
  const items = (data as { items?: unknown } | undefined)?.items;
  return (
    Array.isArray(items) &&
    items.some((pin: { item_id?: unknown }) => tasks.has(String(pin.item_id).toLowerCase()))
  );
}

const PIN_MEMORY_MS = 75_000;

export function createPinMemory() {
  const until = new Map<string, number>();
  const forgetOld = (now: number) => {
    for (const [id, end] of until) if (end <= now) until.delete(id);
  };
  return {
    remember(data: unknown, tasks: ReadonlySet<string>, now: number) {
      forgetOld(now);
      for (const id of tasks) {
        if (pinsAnyOf(data, new Set([id]))) until.set(id, now + PIN_MEMORY_MS);
      }
    },
    recalls(tasks: ReadonlySet<string>, now: number): boolean {
      forgetOld(now);
      return [...tasks].some((id) => until.has(id));
    },
    clear() {
      until.clear();
    },
  };
}

export function showsOpenTaskCounts(queryKey: readonly unknown[]): boolean {
  const { division_id, purpose } = paramsOf(queryKey);
  return pathOf(queryKey) === PEOPLE && division_id !== undefined && purpose === undefined;
}

export function showsKnowledgeLists(queryKey: readonly unknown[]): boolean {
  return KNOWLEDGE_LISTS.has(pathOf(queryKey) ?? "");
}

export function mayChangeKnowledgeLists(batch: Batch): boolean {
  return batch.knowledge.size > 0 || batch.knowledgeComments.size > 0;
}

export function mayChangeTaskTotals(batch: Batch): boolean {
  return batch.live || batch.tasks.size > 0;
}

export function searchesTasks(queryKey: readonly unknown[]): boolean {
  return pathOf(queryKey) === TASKS && Boolean(paramsOf(queryKey)["q"]);
}

export function batchMatcher(batch: Batch): (queryKey: readonly unknown[]) => boolean {
  const exact = new Set<string>();
  const prefixes: string[] = [];
  if (batch.live) prefixes.push(...LIVE_PREFIXES);
  if (batch.inbox) prefixes.push(NOTIFICATIONS, SNOOZES);
  if (batch.live || batch.inbox) exact.add(ME);
  if (batch.tasks.size > 0) exact.add(REVIEWS);
  for (const id of batch.tasks) {
    exact.add(`${API}/tasks/${id}`);
    exact.add(`${API}/tasks/${id}/activity`);
    exact.add(`${API}/tasks/${id}/feed`);
    exact.add(`${API}/tasks/${id}/follow`);
    prefixes.push(`${API}/tasks/${id}/followers`);
  }
  for (const id of batch.comments) {
    prefixes.push(`${API}/tasks/${id}/comments`);
    exact.add(`${API}/tasks/${id}/feed`);
  }
  for (const id of batch.attachments) {
    prefixes.push(`${API}/tasks/${id}/attachments`);
    exact.add(`${API}/tasks/${id}/feed`);
  }
  for (const id of batch.boards) {
    exact.add(`${API}/projects/${id}`);
    exact.add(`${API}/projects/${id}/board-columns`);
  }
  for (const id of batch.knowledge) {
    exact.add(`${KNOWLEDGE}/${id}`);
    exact.add(`${KNOWLEDGE}/${id}/activity`);
    prefixes.push(`${KNOWLEDGE}/${id}/document/versions`);
  }
  for (const id of batch.knowledgeComments) {
    prefixes.push(`${KNOWLEDGE}/${id}/comments`);
    exact.add(`${KNOWLEDGE}/${id}/activity`);
  }
  const messagesMayChange = batch.inbox || batch.comments.size > 0;
  return (queryKey) => {
    if (batch.all) return true;
    if (messagesMayChange && showsUnreadMark(queryKey)) return true;
    const path = pathOf(queryKey);
    if (path === null) return false;
    if (exact.has(path)) return true;
    return prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  };
}
