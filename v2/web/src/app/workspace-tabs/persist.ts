import { apiFetch, isApiError } from "@/api/client";
import { AuditEntityType } from "@/api/generated/model/auditEntityType";
import type { WorkspaceTab } from "@/api/generated/model/workspaceTab";
import type { WorkspaceTabs } from "@/api/generated/model/workspaceTabs";
import type { WorkspaceTabsUpdate } from "@/api/generated/model/workspaceTabsUpdate";
import { reportError } from "@/app/error-reporter";
import { navigationOrigins } from "@/app/navigation-origin";

import {
  currentRouteId,
  isStoredRoute,
  isNewFormRoute,
  isTabRoute,
  sameNewForm,
  sameTarget,
  TAB_LIMIT,
  withoutDuplicateTargets,
  type Tab,
  type TabSearch,
} from "./model";
import {
  getTabsState,
  rememberRestoredActive,
  replaceTabs,
  subscribeTabs,
  type TabsState,
} from "./store";
import { setServerTitles } from "./titles";

const URL_TABS = "/api/v1/me/workspace-tabs";
const DEBOUNCE_MS = 1000;
const RETRY_MS = 15_000;
const MAX_STALE_MERGE_ATTEMPTS = 2;

type Form = "uuid" | "date" | "week" | "year" | "limit" | "bool" | "pic" | readonly string[];
const U = "uuid",
  D = "date";
const LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR = { limit: "limit" } as const;
const SESSION_ONLY_ORIGIN = "my-kpis";
const ABOUT = ["edit", "mission"],
  EDIT = ["edit"],
  FROM = navigationOrigins.filter((origin) => origin !== SESSION_ONLY_ORIGIN);
const SEARCH_ALLOWLIST: Record<string, Record<string, Form>> = {
  "/_app/tasks/": {
    due: ["overdue", "today", "week", "none"],
    pic: "pic",
    label: U,
    project: U,
    division: U,
    new: ["task"],
    division_id: U,
  },
  "/_app/workload": { division_id: U, week: "week" },
  "/_app/project-durations": { division_id: U, from: D, to: D },
  "/_app/overview/": { ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR, year: "year", division: U },
  "/_app/division/": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    division: U,
    year: "year",
    risk: ["on_track", "at_risk", "late", "not_measured"],
    mission: U,
    new: ["objective"],
    edit: U,
    about: ABOUT,
    rename: ["division"],
    supervisors: EDIT,
    from: FROM,
  },
  "/_app/division/kpis": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    division: U,
    year: "year",
    risk: ["on_track", "at_risk", "late", "not_measured"],
    about: ABOUT,
    rename: ["division"],
    supervisors: EDIT,
    view: ["periods"],
    needs_checkin: "bool",
    from: FROM,
  },
  "/_app/division/import": { division: U, year: "year" },
  "/_app/overview/overdue-tasks": { ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR, division: U },
  "/_app/division/members": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    division: U,
    year: "year",
    about: ABOUT,
    rename: ["division"],
    supervisors: EDIT,
    from: FROM,
  },
  "/_app/objectives/$objectiveId/": {
    from: FROM,
    edit: ["objective"],
    people: EDIT,
    actual: U,
    task: U,
    kpis: ["all"],
    kpi: U,
    checkin: ["new"],
  },
  "/_app/kpis/$kpiId": { checkin: ["new", "edit"], period: D, task: ["new"], from: FROM },
  "/_app/projects/": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    status: ["active", "completed", "cancelled"],
    risk: ["on_track", "at_risk", "late"],
    division_id: U,
    from: FROM,
  },
  "/_app/projects/new": { template: U },
  "/_app/projects/$projectId": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    people: EDIT,
    new: ["task"],
    tasks: ["all"],
    from: FROM,
  },
  "/_app/projects/templates/": LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
  "/_app/projects/templates/$templateId/": { tasks: ["all"] },
  "/_app/tasks/$taskId": { edit: ["details", "planning"], from: FROM },
  "/_app/reviews/": { ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR, status: ["pending", "decided"] },
  "/_app/reviews/$reviewId": { from: FROM },
  "/_app/knowledge/": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    kind: ["sop", "guide", "reference", "note"],
    division_id: U,
    from: FROM,
  },
  "/_app/knowledge/$id/": { from: FROM, version: U },
  "/_app/org/": { ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR, new: ["division"] },
  "/_app/org/divisions/$divisionId/": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    new: ["team"],
    team: U,
    supervisors: EDIT,
    about: ABOUT,
    rename: ["division"],
    from: FROM,
  },
  "/_app/users": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    role: ["admin", "manager", "supervisor", "staff"],
    status: ["active", "disabled"],
    division_id: U,
    ecopa_linked: "bool",
    new: ["user"],
  },
  "/_app/audit": {
    ...LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
    entity_type: Object.values(AuditEntityType),
    entity_id: U,
    actor_id: U,
    user_id: U,
    from: D,
    to: D,
    event: U,
  },
  "/_app/platform/ecopa/sync": LIST_PAGE_SIZE_WITHOUT_STORED_CURSOR,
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
  if (form === "pic") {
    return value === "none" || (typeof value === "string" && PATTERN.uuid!.test(value))
      ? value
      : undefined;
  }
  if (form === "year") return intIn(value, 2000, 2100);
  if (form === "limit") return intIn(value, 1, 100);
  if (form === "bool") {
    if (typeof value === "boolean") return value;
    return value === "true" ? true : value === "false" ? false : undefined;
  }
  return typeof value === "string" && PATTERN[form]!.test(value) ? value : undefined;
}

export function storedSearch(
  routeId: string,
  search: TabSearch,
): Record<string, string | number | boolean> {
  const allowed = SEARCH_ALLOWLIST[routeId] ?? {};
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

export type BuildHref = (
  routeId: string,
  params: Record<string, string>,
  search: TabSearch,
) => string | null;

let versionNullUntilFirstRead: number | null = null;
let lastSyncedTabIds = new Set<string>();
let lastSyncedTabsJsonWithoutActive = "";
let lastSyncedActiveTabId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let inFlight: Promise<void> | null = null;
let userGeneration = 0;
let unsubscribe: (() => void) | null = null;
let buildHref: BuildHref = () => null;

function fromStored(tab: WorkspaceTab): Tab | null {
  const routeId = currentRouteId(tab.route_id);
  if (!isTabRoute(routeId)) return null;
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
  versionNullUntilFirstRead = server.version;
  lastSyncedTabIds = new Set(server.tabs.map((tab) => tab.id));
}

function hydrate(server: WorkspaceTabs) {
  const local = getTabsState();
  const merged = withoutDuplicateTargets(
    server.tabs.map(fromStored).filter((tab): tab is Tab => tab !== null),
  );
  if (server.active_tab_id) {
    const active = merged.find((tab) => tab.id === server.active_tab_id);
    if (active) active.lastActiveAt = 1;
  }
  let activeId = local.activeId;
  const reloadedForm = merged.find(
    (t) => t.id === server.active_tab_id && isNewFormRoute(t.routeId),
  );
  const remap = new Map<string, string>();
  for (const tab of local.tabs) {
    const same =
      merged.find((t) => sameTarget(t, tab.routeId, tab.params, tab.search)) ??
      (tab.id === local.activeId && reloadedForm && sameNewForm(reloadedForm, tab)
        ? reloadedForm
        : undefined);
    if (same && same.id !== tab.id && !merged.some((t) => t.id === tab.id))
      remap.set(tab.id, same.id);
    if (same) {
      Object.assign(same, {
        routeId: tab.routeId,
        params: tab.params,
        search: tab.search,
        href: tab.href,
        lastActiveAt: tab.lastActiveAt,
      });
      if (activeId === tab.id) activeId = same.id;
    } else {
      merged.push(tab);
    }
  }
  while (merged.length > TAB_LIMIT) {
    const victims = merged.filter((tab) => !tab.pinned && tab.id !== activeId);
    const lru = victims.sort((a, b) => a.lastActiveAt - b.lastActiveAt)[0];
    if (!lru) break;
    merged.splice(merged.indexOf(lru), 1);
  }
  remember(server);
  const stored = server.tabs.map(fromStored).filter((tab): tab is Tab => tab !== null);
  const known = toPayload({ tabs: stored, activeId: server.active_tab_id });
  lastSyncedTabsJsonWithoutActive = server.tabs.some(hasLegacySearch)
    ? ""
    : JSON.stringify(known.tabs);
  lastSyncedActiveTabId = known.active_tab_id ?? null;
  for (const [from, into] of idRemap(local.tabs, merged))
    if (!remap.has(from)) remap.set(from, into);
  replaceTabs(merged, activeId, remap);
  rememberRestoredActive(reloadedForm?.id ?? null);
}

function hasLegacySearch(tab: WorkspaceTab): boolean {
  const kept = storedSearch(currentRouteId(tab.route_id), tab.search);
  return Object.keys(tab.search).some((key) => !Object.hasOwn(kept, key));
}

function idRemap(before: readonly Tab[], after: readonly Tab[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const tab of before) {
    if (after.some((t) => t.id === tab.id)) continue;
    const into = after.find((t) => sameTarget(t, tab.routeId, tab.params, tab.search));
    if (into) map.set(tab.id, into.id);
  }
  return map;
}

function mergeStale(server: WorkspaceTabs) {
  const local = getTabsState();
  const serverIds = new Set(server.tabs.map((tab) => tab.id));
  const localIds = new Set(local.tabs.map((tab) => tab.id));
  const tabs = local.tabs.filter(
    (tab) => serverIds.has(tab.id) || !lastSyncedTabIds.has(tab.id) || tab.id === local.activeId,
  );
  for (const stored of server.tabs) {
    if (localIds.has(stored.id) || lastSyncedTabIds.has(stored.id) || tabs.length >= TAB_LIMIT)
      continue;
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
    if (gen !== userGeneration) return false;
    hydrate(server);
    return true;
  } catch (error) {
    if (gen === userGeneration && !isApiError(error)) reportError(error);
    return false;
  }
}

async function write(gen: number, withActive: boolean, attempt = 0): Promise<void> {
  if (versionNullUntilFirstRead === null) {
    if (!(await load(gen))) return retryLater();
  }
  const payload = toPayload(getTabsState());
  const tabsJson = JSON.stringify(payload.tabs);
  const active = payload.active_tab_id ?? null;
  if (gen !== userGeneration) return;
  const unstoredActiveKeepsServerActive = active === null;
  if (
    tabsJson === lastSyncedTabsJsonWithoutActive &&
    (!withActive || unstoredActiveKeepsServerActive || active === lastSyncedActiveTabId)
  )
    return;
  const json = JSON.stringify(payload);
  try {
    const server = await apiFetch<WorkspaceTabs>(URL_TABS, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": `"${versionNullUntilFirstRead}"` },
      body: json,
      keepalive: true,
    });
    if (gen !== userGeneration) return;
    remember(server);
    lastSyncedTabsJsonWithoutActive = tabsJson;
    lastSyncedActiveTabId = active;
  } catch (error) {
    if (gen !== userGeneration) return;
    if (isApiError(error) && error.status === 412 && attempt < MAX_STALE_MERGE_ATTEMPTS) {
      try {
        const server = await apiFetch<WorkspaceTabs>(URL_TABS, { method: "GET" });
        if (gen !== userGeneration) return;
        mergeStale(server);
      } catch {
        return retryLater();
      }
      return write(gen, withActive, attempt + 1);
    }
    if (isRejectedPermanentlyNotWorthRetrying(error)) {
      lastSyncedTabsJsonWithoutActive = tabsJson;
      lastSyncedActiveTabId = active;
      reportError(error);
      return;
    }
    retryLater();
  }
}

function isRejectedPermanentlyNotWorthRetrying(error: unknown): boolean {
  return isApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429;
}

function retryLater() {
  clearTimeout(timer);
  timer = setTimeout(flush, RETRY_MS);
}

function flush(withActive = false) {
  clearTimeout(timer);
  if (inFlight) {
    void inFlight.then(() => (withActive ? flush(true) : schedule()));
    return;
  }
  const gen = userGeneration;
  inFlight = write(gen, withActive).finally(() => {
    inFlight = null;
  });
}

function schedule() {
  if (versionNullUntilFirstRead === null) return;
  clearTimeout(timer);
  timer = setTimeout(flush, DEBOUNCE_MS);
}

function sameTabs(): boolean {
  return JSON.stringify(toPayload(getTabsState()).tabs) === lastSyncedTabsJsonWithoutActive;
}

function onChange() {
  if (versionNullUntilFirstRead === null || sameTabs()) return;
  schedule();
}

export function startSync(build: BuildHref) {
  buildHref = build;
  if (unsubscribe) return;
  unsubscribe = subscribeTabs(onChange);
  const gen = userGeneration;
  void load(gen);
  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("pagehide", onLeave);
}

function onLeave() {
  if (versionNullUntilFirstRead !== null) flush(true);
}

function onHidden() {
  if (document.visibilityState === "hidden") onLeave();
}

export function stopSync() {
  userGeneration++;
  clearTimeout(timer);
  timer = undefined;
  unsubscribe?.();
  unsubscribe = null;
  document.removeEventListener("visibilitychange", onHidden);
  window.removeEventListener("pagehide", onLeave);
  versionNullUntilFirstRead = null;
  lastSyncedTabIds = new Set();
  lastSyncedTabsJsonWithoutActive = "";
  lastSyncedActiveTabId = null;
  inFlight = null;
}
