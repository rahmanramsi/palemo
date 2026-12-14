// WT-6: open pages are stored per user through GET/PUT /me/workspace-tabs (ETag/If-Match, not
// audited). Only the contract's route ids, UUID params and allowlisted search keys are sent; free
// text (`q`, `project_type`, …) never leaves the browser (the API answers 422 otherwise), and
// neither does a list `cursor` (it is bound to the filters, free text included, and holds the last
// row's sort values). Writes are debounced and skipped when the tabs didn't change: switching
// between open pages or typing in a search box sends nothing; the current tab is written with the
// next change of the list, or when the page is hidden or left. 412 → read again, merge, write again.
import { apiFetch, isApiError } from "@/api/client";
import { AuditEntityType } from "@/api/generated/model/auditEntityType";
import type { WorkspaceTab } from "@/api/generated/model/workspaceTab";
import type { WorkspaceTabs } from "@/api/generated/model/workspaceTabs";
import type { WorkspaceTabsUpdate } from "@/api/generated/model/workspaceTabsUpdate";
import { reportError } from "@/app/error-reporter";

import {
  currentRouteId,
  isStoredRoute,
  isTabRoute,
  sameTarget,
  TAB_LIMIT,
  type Tab,
  type TabSearch,
} from "./model";
import { getTabsState, replaceTabs, subscribeTabs, type TabsState } from "./store";
import { setServerTitles } from "./titles";

const URL_TABS = "/api/v1/me/workspace-tabs";
const DEBOUNCE_MS = 1000;
const RETRY_MS = 15_000;

// ---------------------------------------------------------------------------------------------
// Search allowlist (contract table of `replaceWorkspaceTabs`).

type Form = "uuid" | "date" | "week" | "year" | "limit" | "bool" | readonly string[];
const U = "uuid",
  D = "date";
// Lists: the page size only. The API accepts `cursor` too, but a stored cursor would fail
// (invalid_cursor without its filters) and carries derived values of the list's rows.
const LIST = { limit: "limit" } as const;
const ABOUT = ["edit", "mission"],
  EDIT = ["edit"];
const SEARCH: Record<string, Record<string, Form>> = {
  "/_app/my-work": {
    due: ["today", "overdue", "week", "all"],
    new: ["task"],
    division_id: U,
    kpi: U,
    checkin: ["new", "all"],
  },
  "/_app/workload": { division_id: U, week: "week" },
  "/_app/project-durations": { division_id: U, from: D, to: D },
  "/_app/overview/": { ...LIST, year: "year", division: U },
  "/_app/division/": {
    ...LIST,
    division: U,
    year: "year",
    risk: ["on_track", "at_risk", "late", "not_measured"],
    mission: U,
    new: ["objective"],
    edit: U,
    about: ABOUT,
    rename: ["division"],
    supervisors: EDIT,
  },
  "/_app/division/kpis": {
    ...LIST,
    division: U,
    year: "year",
    risk: ["on_track", "at_risk", "late", "not_measured"],
    about: ABOUT,
    rename: ["division"],
    supervisors: EDIT,
    view: ["periods"],
    needs_checkin: "bool",
  },
  "/_app/division/import": { division: U, year: "year" },
  "/_app/overview/overdue-tasks": { ...LIST, division: U },
  "/_app/division/members": {
    ...LIST,
    division: U,
    year: "year",
    about: ABOUT,
    rename: ["division"],
    supervisors: EDIT,
  },
  "/_app/objectives/$objectiveId/": {
    from: ["overview"],
    edit: ["objective"],
    people: EDIT,
    actual: U,
    task: U,
    kpis: ["all"],
    kpi: U,
    checkin: ["new"],
  },
  "/_app/kpis/$kpiId": { checkin: ["new", "edit"], period: D, task: ["new"] },
  "/_app/projects/": {
    ...LIST,
    status: ["active", "completed", "cancelled"],
    risk: ["on_track", "at_risk", "late"],
    division_id: U,
  },
  "/_app/projects/new": { template: U },
  "/_app/projects/$projectId": { ...LIST, people: EDIT, new: ["task"], tasks: ["all"] },
  "/_app/projects/templates/": LIST,
  "/_app/projects/templates/$templateId/": { tasks: ["all"] },
  "/_app/tasks/$taskId": { edit: ["details", "planning"] },
  "/_app/reviews/": { ...LIST, status: ["pending", "decided"] },
  "/_app/knowledge/": { ...LIST, kind: ["sop", "guide", "reference", "note"], division_id: U },
  "/_app/org/": { ...LIST, new: ["division"] },
  "/_app/org/divisions/$divisionId/": {
    ...LIST,
    new: ["team"],
    team: U,
    supervisors: EDIT,
    about: ABOUT,
    rename: ["division"],
  },
  "/_app/users": {
    ...LIST,
    role: ["admin", "manager", "supervisor", "staff"],
    status: ["active", "disabled"],
    division_id: U,
    ecopa_linked: "bool",
    new: ["user"],
  },
  "/_app/audit": {
    ...LIST,
    entity_type: Object.values(AuditEntityType),
    entity_id: U,
    actor_id: U,
    from: D,
    to: D,
    event: U,
  },
  "/_app/platform/ecopa/sync": LIST,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATTERN: Record<string, RegExp> = {
  uuid: UUID,
  date: /^\d{4}-\d{2}-\d{2}$/,
  week: /^\d{4}-W\d{2}$/,
};

function intIn(value: unknown, min: number, max: number): number | undefined {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : undefined;
}

function valueFor(form: Form, value: unknown): string | number | boolean | undefined {
  if (typeof form !== "string") {
    return typeof value === "string" && form.includes(value) ? value : undefined;
  }
  if (form === "year") return intIn(value, 2000, 2100);
  if (form === "limit") return intIn(value, 1, 100);
  if (form === "bool") {
    if (typeof value === "boolean") return value;
    return value === "true" ? true : value === "false" ? false : undefined;
  }
  return typeof value === "string" && PATTERN[form]!.test(value) ? value : undefined;
}

/** Only the route's allowlisted keys with valid values; everything else (free text) is dropped. */
export function storedSearch(
  routeId: string,
  search: TabSearch,
): Record<string, string | number | boolean> {
  const allowed = SEARCH[routeId] ?? {};
  const out: Record<string, string | number | boolean> = {};
  for (const key of Object.keys(allowed).sort()) {
    const value = valueFor(allowed[key]!, search[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function toStored(tab: Tab): WorkspaceTab | null {
  if (!isStoredRoute(tab.routeId)) return null;
  if (!Object.values(tab.params).every((value) => UUID.test(value))) return null;
  return {
    id: tab.id,
    route_id: tab.routeId as WorkspaceTab["route_id"],
    params: tab.params,
    search: storedSearch(tab.routeId, tab.search),
    pinned: tab.pinned,
  };
}

function toPayload(state: TabsState): WorkspaceTabsUpdate {
  const tabs = state.tabs.map(toStored).filter((tab): tab is WorkspaceTab => tab !== null);
  const activeId = tabs.some((tab) => tab.id === state.activeId) ? state.activeId : null;
  return { tabs: tabs.slice(0, TAB_LIMIT), active_tab_id: activeId };
}

// ---------------------------------------------------------------------------------------------
// Sync.

export type BuildHref = (
  routeId: string,
  params: Record<string, string>,
  search: TabSearch,
) => string | null;

let version: number | null = null; // null until the first GET succeeded
let baseIds = new Set<string>(); // tab ids of the last state read from / written to the API
let lastSent = ""; // the stored tabs as last written or read (JSON), without the current tab
let lastActive: string | null = null; // current tab as last written or read
let timer: ReturnType<typeof setTimeout> | undefined;
let inFlight: Promise<void> | null = null;
let generation = 0; // bumped on reset: answers for a previous user are ignored
let unsubscribe: (() => void) | null = null;
let buildHref: BuildHref = () => null;

function fromStored(tab: WorkspaceTab): Tab | null {
  const routeId = currentRouteId(tab.route_id);
  if (!isTabRoute(routeId)) return null;
  // Only today's allowlist: a key stored by an older version (a list `cursor`, bound to filters
  // that are gone) would open the page in an error state.
  const search = storedSearch(routeId, tab.search);
  const href = buildHref(routeId, tab.params, search);
  if (!href) return null;
  return {
    id: tab.id,
    routeId,
    params: tab.params,
    search,
    pinned: tab.pinned,
    href,
    lastActiveAt: 0,
  };
}

function remember(server: WorkspaceTabs) {
  setServerTitles(server.titles);
  version = server.version;
  baseIds = new Set(server.tabs.map((tab) => tab.id));
}

/** First read: the stored tabs plus the page(s) opened in this window before it answered. */
function hydrate(server: WorkspaceTabs) {
  const local = getTabsState();
  const merged = server.tabs.map(fromStored).filter((tab): tab is Tab => tab !== null);
  if (server.active_tab_id) {
    const active = merged.find((tab) => tab.id === server.active_tab_id);
    if (active) active.lastActiveAt = 1;
  }
  let activeId = local.activeId;
  for (const tab of local.tabs) {
    const same = merged.find((t) => sameTarget(t, tab.routeId, tab.params, tab.search));
    if (same) {
      Object.assign(same, { search: tab.search, href: tab.href, lastActiveAt: tab.lastActiveAt });
      if (activeId === tab.id) activeId = same.id;
    } else {
      merged.push(tab);
    }
  }
  // Over the limit (stored tabs + pages opened here): drop the least recently used unpinned ones.
  while (merged.length > TAB_LIMIT) {
    const victims = merged.filter((tab) => !tab.pinned && tab.id !== activeId);
    const lru = victims.sort((a, b) => a.lastActiveAt - b.lastActiveAt)[0];
    if (!lru) break;
    merged.splice(merged.indexOf(lru), 1);
  }
  // Known before the list changes, so the change schedules a write only if it differs.
  remember(server);
  const stored = server.tabs.map(fromStored).filter((tab): tab is Tab => tab !== null);
  const known = toPayload({ tabs: stored, activeId: server.active_tab_id });
  // Stored with keys outside today's allowlist (legacy `cursor`): write the cleaned list once.
  lastSent = server.tabs.some(hasLegacySearch) ? "" : JSON.stringify(known.tabs);
  lastActive = known.active_tab_id ?? null;
  replaceTabs(merged, activeId, idRemap(local.tabs, merged));
}

function hasLegacySearch(tab: WorkspaceTab): boolean {
  const kept = storedSearch(currentRouteId(tab.route_id), tab.search);
  return Object.keys(tab.search).some((key) => !Object.hasOwn(kept, key));
}

/** Local tab id → id it was merged into (pages already stored under another id). */
function idRemap(before: readonly Tab[], after: readonly Tab[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const tab of before) {
    if (after.some((t) => t.id === tab.id)) continue;
    const into = after.find((t) => sameTarget(t, tab.routeId, tab.params, tab.search));
    if (into) map.set(tab.id, into.id);
  }
  return map;
}

/** 412: three-way merge by tab id against the last synced state (base), local edits win. */
function mergeStale(server: WorkspaceTabs) {
  const local = getTabsState();
  const serverIds = new Set(server.tabs.map((tab) => tab.id));
  const localIds = new Set(local.tabs.map((tab) => tab.id));
  // Kept: in both, added here, or the page on screen (even when another window closed it).
  const tabs = local.tabs.filter(
    (tab) => serverIds.has(tab.id) || !baseIds.has(tab.id) || tab.id === local.activeId,
  );
  // Added in another window (not closed here), unless the same page is already open here.
  for (const stored of server.tabs) {
    if (localIds.has(stored.id) || baseIds.has(stored.id) || tabs.length >= TAB_LIMIT) continue;
    const tab = fromStored(stored);
    if (tab && !tabs.some((t) => sameTarget(t, tab.routeId, tab.params, tab.search)))
      tabs.push(tab);
  }
  remember(server);
  replaceTabs(tabs, local.activeId);
}

async function load(gen: number): Promise<boolean> {
  try {
    const server = await apiFetch<WorkspaceTabs>(URL_TABS, { method: "GET" });
    if (gen !== generation) return false;
    hydrate(server);
    return true;
  } catch (error) {
    if (gen === generation && !isApiError(error)) reportError(error);
    return false;
  }
}

/** `withActive`: also write when only the current tab changed (page hidden or left). */
async function write(gen: number, withActive: boolean, attempt = 0): Promise<void> {
  if (version === null) {
    if (!(await load(gen))) return retryLater();
  }
  const payload = toPayload(getTabsState());
  const tabsJson = JSON.stringify(payload.tabs);
  const active = payload.active_tab_id ?? null;
  if (gen !== generation) return;
  // A current page that isn’t stored (unavailable) is not a reason to write: keep the
  // server's last current tab rather than overwrite it with null.
  if (tabsJson === lastSent && (!withActive || active === null || active === lastActive)) return;
  const json = JSON.stringify(payload);
  try {
    const server = await apiFetch<WorkspaceTabs>(URL_TABS, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": `"${version}"` },
      body: json,
      keepalive: true,
    });
    if (gen !== generation) return;
    remember(server);
    lastSent = tabsJson;
    lastActive = active;
  } catch (error) {
    if (gen !== generation) return;
    if (isApiError(error) && error.status === 412 && attempt < 2) {
      try {
        const server = await apiFetch<WorkspaceTabs>(URL_TABS, { method: "GET" });
        if (gen !== generation) return;
        mergeStale(server);
      } catch {
        return retryLater();
      }
      return write(gen, withActive, attempt + 1);
    }
    if (isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429) {
      // A request the API rejects (422: a key outside the allowlist) would fail again: don't loop.
      lastSent = tabsJson;
      lastActive = active;
      reportError(error);
      return;
    }
    retryLater(); // offline, 429, 5xx: try again later
  }
}

function retryLater() {
  clearTimeout(timer);
  timer = setTimeout(flush, RETRY_MS);
}

function flush(withActive = false) {
  clearTimeout(timer);
  if (inFlight) {
    // Changes made meanwhile are written when the current request has finished.
    void inFlight.then(() => (withActive ? flush(true) : schedule()));
    return;
  }
  const gen = generation;
  inFlight = write(gen, withActive).finally(() => {
    inFlight = null;
  });
}

function schedule() {
  if (version === null) return; // the first GET writes nothing on its own
  clearTimeout(timer);
  timer = setTimeout(flush, DEBOUNCE_MS);
}

function sameTabs(): boolean {
  return JSON.stringify(toPayload(getTabsState()).tabs) === lastSent;
}

/** A change of the list (not only of the current tab) schedules a write. */
function onChange() {
  if (version === null || sameTabs()) return;
  schedule();
}

/** Start syncing for the signed-in user (idempotent). */
export function startSync(build: BuildHref) {
  buildHref = build;
  if (unsubscribe) return;
  unsubscribe = subscribeTabs(onChange);
  const gen = generation;
  void load(gen);
  // Leaving the page (tab hidden): write pending changes now instead of waiting.
  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("pagehide", onLeave);
}

/** Leaving or hiding the page: write pending changes and the current tab now (keepalive). */
function onLeave() {
  if (version !== null) flush(true);
}

function onHidden() {
  if (document.visibilityState === "hidden") onLeave();
}

/** Sign-out / user switch: drop pending writes and everything known about the previous user. */
export function stopSync() {
  generation++;
  clearTimeout(timer);
  timer = undefined;
  unsubscribe?.();
  unsubscribe = null;
  document.removeEventListener("visibilitychange", onHidden);
  window.removeEventListener("pagehide", onLeave);
  version = null;
  baseIds = new Set();
  lastSent = "";
  lastActive = null;
  inFlight = null;
}
