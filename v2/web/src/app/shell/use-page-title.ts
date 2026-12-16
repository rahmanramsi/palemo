import type { MessageDescriptor } from "@lingui/core";
import { useLocation, useMatches } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";

import { navigationFor, type NavItem } from "@/app/navigation";
import {
  areaOfOrigin,
  originOfArea,
  originOfRoute,
  setDisplayedAreaHref,
  type NavigationOrigin,
} from "@/app/navigation-origin";
import { useSession } from "@/app/session";

export function usePageTitle(): MessageDescriptor | undefined {
  const { me } = useSession();
  const all = me?.permissions.view_all_divisions === true;
  const override = useTitleOverride();
  const title = useMatches({
    select: (matches) => {
      const data = matches.findLast((match) => match.staticData.title)?.staticData;
      return (all ? data?.allDivisionsTitle : undefined) ?? data?.title;
    },
  });
  return override ?? title;
}

interface ShellValues {
  override: MessageDescriptor | null;
  entity: string | null;
  area: string | null;
}
const shell: ShellValues = { override: null, entity: null, area: null };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function useShellValue<K extends keyof ShellValues>(key: K): ShellValues[K] {
  return useSyncExternalStore(subscribe, () => shell[key]);
}

function usePublish<K extends keyof ShellValues>(key: K, value: ShellValues[K] | undefined) {
  useEffect(() => {
    if (!value) return;
    const set = (v: ShellValues[K] | null) => {
      shell[key] = v as ShellValues[K];
      listeners.forEach((listener) => listener());
    };
    set(value);
    return () => set(null);
  }, [key, value]);
}

export const useTitleOverride = () => useShellValue("override");

export const usePageTitleOverride = (title: MessageDescriptor | undefined) =>
  usePublish("override", title);

export const useEntityTitle = () => useShellValue("entity");

export const useDocumentEntityTitle = (title: string | undefined) => usePublish("entity", title);

const useOwnedNavArea = () => useShellValue("area");

export const useSetOwnedNavArea = (href: string | undefined) => usePublish("area", href);

const areaAliases: readonly [prefix: string, candidates: readonly string[]][] = [
  ["/projects", ["/projects", "/overview"]],
  ["/objectives/", ["/division", "/org"]],
  ["/kpis/", ["/division", "/org"]],
  ["/division", ["/division", "/org"]],
];
export function aliasAreasFor(pathname: string): readonly string[] {
  return areaAliases.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? [];
}

const keepsPreviousArea: readonly [prefix: string, areas: readonly string[] | null][] = [
  ["/tasks/", null],
  ["/kpis/", ["/tasks", "/my-kpis"]],
];
let previousArea: string | null = null;

const areaWhereTasksAreWorkedOn = "/tasks";
const areasWithRecordPagesBelow = new Set(["/tasks"]);

const within = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

function useNavItems(): NavItem[] {
  const { role, me } = useSession();
  const nav = navigationFor(role, me?.permissions);
  return [...nav.primary, ...nav.secondary, ...nav.installation];
}

export function useNavigationOrigin(): NavigationOrigin | null {
  const items = useNavItems();
  const origin = useMatches({
    select: (matches) => {
      const leaf = matches.at(-1);
      return originOfRoute(leaf?.routeId, leaf?.search);
    },
  });
  return origin && items.some((item) => item.to === areaOfOrigin[origin]) ? origin : null;
}

export function useCurrentNavItem(): NavItem | undefined {
  const owner = useOwnerNavItem();
  const items = useNavItems();
  const origin = useNavigationOrigin();
  return (origin ? items.find((item) => item.to === areaOfOrigin[origin]) : undefined) ?? owner;
}

export function useOwnerNavItem(): NavItem | undefined {
  const pathname = useLocation({ select: (l) => l.pathname });
  const owned = useOwnedNavArea();
  const items = useNavItems();
  const byHref = (href: string | null | undefined) =>
    href ? items.find((item) => item.to === href) : undefined;
  let item: NavItem | undefined;
  for (const entry of items) {
    if (!within(pathname, entry.to as string)) continue;
    if (areasWithRecordPagesBelow.has(entry.to as string) && pathname !== entry.to) continue;
    if (!item || (entry.to as string).length > (item.to as string).length) item = entry;
  }
  item ??= byHref(owned);
  const aliasItem = item
    ? undefined
    : areaAliases
        .find(([prefix]) => pathname.startsWith(prefix))?.[1]
        .map(byHref)
        .find(Boolean);
  const keeps = item
    ? undefined
    : keepsPreviousArea.find(([prefix]) => pathname.startsWith(prefix));
  const kept =
    keeps && previousArea && (keeps[1] === null || keeps[1].includes(previousArea))
      ? byHref(previousArea)
      : undefined;
  if (!item && !kept) item = aliasItem;
  const fromPrevious = !item && keeps ? (kept ?? byHref(areaWhereTasksAreWorkedOn)) : undefined;
  const href = item ? (item.to as string) : null;
  useEffect(() => {
    if (href) previousArea = href;
  }, [href]);
  return item ?? fromPrevious;
}

export function usePreviousNavArea(): string | null {
  const [area] = useState(() => previousArea);
  return area;
}

export function useRoleHasArea(to: string): boolean {
  const { role, me } = useSession();
  if (!role) return true;
  const nav = navigationFor(role, me?.permissions);
  return [...nav.primary, ...nav.secondary, ...nav.installation].some((item) => item.to === to);
}

export const useCurrentNavHref = () => useCurrentNavItem()?.to as string | undefined;

export function useOriginHere(): NavigationOrigin | undefined {
  const origin = useNavigationOrigin();
  const href = useCurrentNavHref();
  return origin ?? originOfArea(href);
}

export function usePublishDisplayedArea() {
  const href = useCurrentNavHref() ?? null;
  useEffect(() => setDisplayedAreaHref(href), [href]);
}

export function useAreaLabel(): MessageDescriptor | undefined {
  return useCurrentNavItem()?.label;
}
