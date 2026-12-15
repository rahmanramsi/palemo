import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

import { useSession } from "@/app/session";
import { useEntityTitle, useTitleOverride } from "@/app/shell/use-page-title";

import { divisionOfSiblingPage, recordSearch, type Tab } from "./model";
import { setLabel, useTabsState } from "./store";

type Named = { name?: unknown; title?: unknown; task?: { title?: unknown } | null };
type Source = [url: (params: Record<string, string>) => string, pick: (data: Named) => unknown];

const name: Source[1] = (data) => data.name;
const title: Source[1] = (data) => data.title;
const project: Source = [(p) => `/api/v1/projects/${p.projectId}`, name];
const template: Source = [(p) => `/api/v1/project-templates/${p.templateId}`, name];
const knowledge: Source = [(p) => `/api/v1/knowledge/${p.id}`, title];
const division: Source = [(p) => `/api/v1/divisions/${p.divisionId}`, name];
const objective: Source = [(p) => `/api/v1/objectives/${p.objectiveId}`, name];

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
const FORM_OF: Record<string, Source> = {
  "/_app/projects/$projectId_/edit": project,
  "/_app/projects/templates/$templateId/edit": template,
  "/_app/org/divisions/$divisionId/edit": division,
  "/_app/objectives/$objectiveId/kpis/new": objective,
  "/_app/objectives/$objectiveId/kpis/$kpiId/edit": [(p) => `/api/v1/kpis/${p.kpiId}`, name],
};
const SECTION_LABEL: Record<string, MessageDescriptor> = {
  "/_app/org/": msg`Organization`,
  "/_app/org/settings": msg`Organization`,
  "/_app/platform/ecopa/": msg`Ecopa integration`,
  "/_app/platform/ecopa/sync": msg`Ecopa integration`,
};
const DIVISION_PAGE: Record<string, MessageDescriptor | "overview" | "division"> = {
  "/_app/division/": "division",
  "/_app/division/members": "division",
  "/_app/division/kpis": "division",
  "/_app/division/import": msg`Import objectives`,
  "/_app/overview/": "overview",
  "/_app/overview/overdue-tasks": msg`Overdue tasks`,
};
const divisionSource: Source = [(p) => `/api/v1/divisions/${p.division}`, name];

function recordOf(tab: Tab): { source: Source; params: Record<string, string> } | undefined {
  const source = RECORD[tab.routeId] ?? FORM_OF[tab.routeId];
  if (source) return { source, params: tab.params };
  const id = DIVISION_PAGE[tab.routeId]
    ? (divisionOfSiblingPage(tab.routeId, tab.params, tab.search) ??
      recordSearch(tab.routeId, tab.search))
    : undefined;
  return id ? { source: divisionSource, params: { division: id } } : undefined;
}

function textOf(source: Source, data: Named | undefined): string | undefined {
  const value = data ? source[1](data) : undefined;
  return typeof value === "string" && value.trim() ? value : undefined;
}

function cachedName(
  queryClient: QueryClient,
  source: Source,
  params: Record<string, string>,
): string | undefined {
  const url = source[0](params);
  const found = textOf(source, queryClient.getQueryData<Named>([url]));
  if (found) return found;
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

const serverTitles = new Map<string, string | null>();

export function setServerTitles(titles: Record<string, string | null | undefined>) {
  serverTitles.clear();
  for (const [id, value] of Object.entries(titles)) {
    serverTitles.set(id, typeof value === "string" && value.trim() ? value : null);
  }
  bump();
}

export function resetServerTitles() {
  serverTitles.clear();
}

export function useTabLabels(activeId: string | null): (tab: Tab) => string {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { me } = useSession();
  const allDivisions = me?.permissions.view_all_divisions === true;
  const override = useTitleOverride();
  const entity = useEntityTitle();
  const { tabs } = useTabsState();
  const titlesTick = useSyncExternalStore(subscribeTick, () => tick);

  const routeTitleOf = (tab: Tab): string => {
    const data = router.routesById[tab.routeId as keyof typeof router.routesById]?.options
      .staticData as
      { title?: MessageDescriptor; allDivisionsTitle?: MessageDescriptor } | undefined;
    const routeMessage = (allDivisions ? data?.allDivisionsTitle : undefined) ?? data?.title;
    return routeMessage ? i18n._(routeMessage) : "";
  };

  const one = (tab: Tab): string => {
    if (tab.id === activeId && override) return i18n._(override);
    const routeTitle = routeTitleOf(tab);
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
      const name = recordName;
      if (page === "division") label = name;
      else if (page === "overview") label = i18n._(msg`${name} overview`);
      else label = `${i18n._(page)} · ${name}`;
    } else if (SECTION_LABEL[tab.routeId]) {
      label = i18n._(SECTION_LABEL[tab.routeId]!);
    }
    if (label) setLabel(tab.id, label);
    return label ?? tab.label ?? (routeTitle || "Palemo");
  };

  const distinct = distinctLabels(tabs, one, routeTitleOf, titlesTick);
  return (tab) => distinct.get(tab.id) ?? one(tab);
}

function distinctLabels(
  tabs: readonly Tab[],
  labelOf: (tab: Tab) => string,
  routeTitleOf: (tab: Tab) => string,
  _titlesTick: number,
): Map<string, string> {
  const labels = new Map(tabs.map((tab) => [tab.id, labelOf(tab)]));
  const routesByLabel = new Map<string, Set<string>>();
  for (const tab of tabs) {
    const label = labels.get(tab.id)!;
    const routes = routesByLabel.get(label) ?? new Set<string>();
    routes.add(tab.routeId);
    routesByLabel.set(label, routes);
  }
  const typed = new Map<string, string>();
  for (const tab of tabs) {
    const label = labels.get(tab.id)!;
    const routeTitle = RECORD[tab.routeId] ? routeTitleOf(tab) : "";
    const sharedAcrossTypes = (routesByLabel.get(label)?.size ?? 0) > 1;
    typed.set(tab.id, sharedAcrossTypes && routeTitle ? `${routeTitle} · ${label}` : label);
  }
  const numbered = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const tab of tabs) {
    const label = typed.get(tab.id)!;
    const count = (seen.get(label) ?? 0) + 1;
    seen.set(label, count);
    numbered.set(tab.id, count > 1 ? `${label} ${count}` : label);
  }
  return numbered;
}
