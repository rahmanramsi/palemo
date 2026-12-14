// WT-7: a tab's label is derived, never stored: the record's name from the Query cache, the title
// the API resolves for each stored tab (`WorkspaceTabs.titles`, every GET/PUT answer: the record of
// a path param, or the division of a `?division=` page), the title the open page publishes, or the
// route's own title ("Project"). Remembered in memory only (purged with the session). No request is
// made for a label: restored tabs are named by the API's titles.
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

import { useSession } from "@/app/session";
import { useEntityTitle, useTitleOverride } from "@/app/shell/use-page-title";

import { recordSearch, type Tab } from "./model";
import { setLabel, useTabsState } from "./store";

type Named = { name?: unknown; title?: unknown; task?: { title?: unknown } | null };
type Source = [url: (params: Record<string, string>) => string, pick: (data: Named) => unknown];

const name: Source[1] = (data) => data.name;
const title: Source[1] = (data) => data.title;
// Literal keys of the generated getGet…QueryKey() functions (no import of the endpoint modules).
const project: Source = [(p) => `/api/v1/projects/${p.projectId}`, name];
const template: Source = [(p) => `/api/v1/project-templates/${p.templateId}`, name];
const knowledge: Source = [(p) => `/api/v1/knowledge/${p.id}`, title];
const division: Source = [(p) => `/api/v1/divisions/${p.divisionId}`, name];
const objective: Source = [(p) => `/api/v1/objectives/${p.objectiveId}`, name];

/** Detail pages: the label is the record's name. */
const RECORD: Record<string, Source> = {
  "/_app/projects/$projectId": project,
  "/_app/projects/templates/$templateId/": template,
  "/_app/tasks/$taskId": [(p) => `/api/v1/tasks/${p.taskId}`, title],
  "/_app/objectives/$objectiveId/": objective,
  "/_app/kpis/$kpiId": [(p) => `/api/v1/kpis/${p.kpiId}`, name],
  "/_app/knowledge/$id/": knowledge,
  "/_app/reviews/$reviewId": [(p) => `/api/v1/reviews/${p.reviewId}`, (data) => data.task?.title],
  "/_app/org/divisions/$divisionId/": division,
};
/** Forms of a record: "<form title> · <record name>". */
const FORM_OF: Record<string, Source> = {
  "/_app/projects/$projectId_/edit": project,
  "/_app/projects/templates/$templateId/edit": template,
  "/_app/knowledge/$id/edit": knowledge,
  "/_app/org/divisions/$divisionId/edit": division,
  "/_app/objectives/$objectiveId/kpis/new": objective,
  "/_app/objectives/$objectiveId/kpis/$kpiId/edit": [(p) => `/api/v1/kpis/${p.kpiId}`, name],
};
/**
 * Pages of one division chosen by `?division=` (model.ts RECORD_SEARCH): "<division> · <page>",
 * like their document title "<division> – <page> – <area>"; the overview as its heading.
 */
const DIVISION_PAGE: Record<string, MessageDescriptor | "overview"> = {
  "/_app/division/": msg`Objectives`,
  "/_app/division/members": msg`Members`,
  "/_app/division/kpis": msg`KPIs`,
  "/_app/division/import": msg`Import objectives`,
  "/_app/overview/": "overview",
  "/_app/overview/overdue-tasks": msg`Overdue tasks`,
};
const divisionSource: Source = [(p) => `/api/v1/divisions/${p.division}`, name];

/** The record a tab is about: the query that names it and its id params. */
function recordOf(tab: Tab): { source: Source; params: Record<string, string> } | undefined {
  const source = RECORD[tab.routeId] ?? FORM_OF[tab.routeId];
  if (source) return { source, params: tab.params };
  const id = DIVISION_PAGE[tab.routeId] ? recordSearch(tab.routeId, tab.search) : undefined;
  return id ? { source: divisionSource, params: { division: id } } : undefined;
}

function textOf(source: Source, data: Named | undefined): string | undefined {
  const value = data ? source[1](data) : undefined;
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** The record's name from the cache: its detail query, else a cached page of its list. */
function cachedName(
  queryClient: QueryClient,
  source: Source,
  params: Record<string, string>,
): string | undefined {
  const url = source[0](params);
  const found = textOf(source, queryClient.getQueryData<Named>([url]));
  if (found) return found;
  // A cached page of its list (`/api/v1/projects?…`) may have it.
  const listUrl = url.slice(0, url.lastIndexOf("/"));
  const id = url.slice(listUrl.length + 1);
  for (const query of queryClient.getQueryCache().findAll({ queryKey: [listUrl] })) {
    const data = query.state.data as
      | {
          items?: (Named & { id?: unknown })[];
          pages?: { items?: (Named & { id?: unknown })[] }[];
        }
      | undefined;
    const items = data?.items ?? data?.pages?.flatMap((page) => page.items ?? []) ?? [];
    const item = items.find((entry) => entry.id === id);
    if (item) return textOf(source, item);
  }
  return undefined;
}

// Labels re-render when the API's titles arrive (the strip doesn't watch the whole Query cache).
let tick = 0;
const tickListeners = new Set<() => void>();
function bump() {
  tick++;
  tickListeners.forEach((listener) => listener());
}
const subscribeTick = (listener: () => void) => {
  tickListeners.add(listener);
  return () => {
    tickListeners.delete(listener);
  };
};

/**
 * Titles from the last answer of /me/workspace-tabs, by tab id. Null: the tab has no record, or
 * the record was deleted or can't be read (the label then stays the route's title, IA-9).
 */
const serverTitles = new Map<string, string | null>();

/** Called with every GET/PUT answer (persist.ts). */
export function setServerTitles(titles: Record<string, string | null | undefined>) {
  serverTitles.clear();
  for (const [id, value] of Object.entries(titles)) {
    serverTitles.set(id, typeof value === "string" && value.trim() ? value : null);
  }
  bump();
}

/** Sign-out / user switch: forget the previous user's titles. */
export function resetServerTitles() {
  serverTitles.clear();
}

/**
 * Returns a function giving each tab's label (call it once per render of the list). Tabs that would
 * read the same get a number, so no two links or close buttons share a name.
 */
export function useTabLabels(activeId: string | null): (tab: Tab) => string {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { me } = useSession();
  const allDivisions = me?.permissions.view_all_divisions === true;
  const override = useTitleOverride();
  const entity = useEntityTitle();
  // Both are read during render, so memoized labels follow the list and the API's titles.
  const { tabs } = useTabsState();
  const titlesTick = useSyncExternalStore(subscribeTick, () => tick);

  const one = (tab: Tab): string => {
    // A page that is not available (403) must not name the record (IA-9).
    if (tab.id === activeId && override) return i18n._(override);
    const data = router.routesById[tab.routeId as keyof typeof router.routesById]?.options
      .staticData as
      { title?: MessageDescriptor; allDivisionsTitle?: MessageDescriptor } | undefined;
    const routeMessage = (allDivisions ? data?.allDivisionsTitle : undefined) ?? data?.title;
    const routeTitle = routeMessage ? i18n._(routeMessage) : "";
    const record = recordOf(tab);
    const recordName =
      (record ? cachedName(queryClient, record.source, record.params) : undefined) ??
      serverTitles.get(tab.id) ??
      undefined;
    let label: string | undefined;
    const page = DIVISION_PAGE[tab.routeId];
    if (RECORD[tab.routeId]) {
      label = recordName ?? (tab.id === activeId ? (entity ?? undefined) : undefined);
    } else if (FORM_OF[tab.routeId]) {
      label = recordName ? `${routeTitle} · ${recordName}` : undefined;
    } else if (page && recordName) {
      // Same message as the overview's heading ("{name} overview").
      const name = recordName;
      label = page === "overview" ? i18n._(msg`${name} overview`) : `${name} · ${i18n._(page)}`;
    }
    if (label) setLabel(tab.id, label);
    return label ?? tab.label ?? (routeTitle || "Palemo");
  };

  const numbered = numberLabels(tabs, one, titlesTick);
  return (tab) => numbered.get(tab.id) ?? one(tab);
}

/** Labels of the whole list (at most the tab limit); equal ones are numbered ("Project 2"). */
function numberLabels(
  tabs: readonly Tab[],
  labelOf: (tab: Tab) => string,
  _titlesTick: number,
): Map<string, string> {
  const numbered = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const tab of tabs) {
    const label = labelOf(tab);
    const count = (seen.get(label) ?? 0) + 1;
    seen.set(label, count);
    numbered.set(tab.id, count > 1 ? `${label} ${count}` : label);
  }
  return numbered;
}
