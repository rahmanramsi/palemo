import type { MessageDescriptor } from "@lingui/core";
import { useLocation, useMatches } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";

import { navigationFor, type NavItem } from "@/app/navigation";
import { useSession } from "@/app/session";

/**
 * Title of the deepest matched route that declares `staticData.title` (its `allDivisionsTitle` for
 * users who see every division: managers and admins, W-15).
 */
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

// Values a mounted page publishes to the shell (one external store):
// - `override`: a page that is not available (403 shown as "Page not available", IA-9) replaces
//   the route title in the top bar and document.title, so neither names a page the user may not open;
// - `entity`: a detail page's record title (plain text) replaces the route title in document.title,
//   so tabs and history can be told apart ("<article title> – Palemo");
// - `area`: href of the nav entry that owns the open detail record when its URL matches no entry
//   (IA-13, e.g. `/tasks/…` → Projects or My work); the sidebar, bottom nav and top bar mark it
//   current like an active route.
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

/** While mounted, publishes `value` (when set) under `key`; cleared on change and unmount. */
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

/** Read by the shell: the override wins over the entity title and the route title. */
export const useTitleOverride = () => useShellValue("override");

/** While mounted, the top bar and document.title show `title` instead of the route's title. */
export const usePageTitleOverride = (title: MessageDescriptor | undefined) =>
  usePublish("override", title);

/** Read by the shell's document-title effect. */
export const useEntityTitle = () => useShellValue("entity");

/** Detail pages: use `title` (once loaded) as the document title while mounted. */
export const useDocumentEntityTitle = (title: string | undefined) => usePublish("entity", title);

/** The owning area's nav href while a detail page that declares one is mounted. */
const useOwnedNavArea = () => useShellValue("area");

/** While mounted (detail pages), the nav entry `href` is the current area. */
export const useSetOwnedNavArea = (href: string | undefined) => usePublish("area", href);

// Paths outside every nav entry whose area follows from the URL alone (IA-12, F-r4-004): an
// objective, its KPI forms and KPI detail belong to the division area ("My division", "Divisions", or for
// admins "Organization"), whichever the role's navigation has.
// Admins have no Projects area (PLAN §4): the project list, its forms and templates belong to
// Overview, where project risk counts lead (F-r6-003). Roles with Projects match it first.
const areaAliases: readonly [prefix: string, candidates: readonly string[]][] = [
  ["/projects", ["/projects", "/overview"]],
  ["/objectives/", ["/division", "/org"]],
  // KPI detail (`/kpis/$kpiId`) belongs where its objective does (contract-web.md §H3).
  ["/kpis/", ["/division", "/org"]],
  ["/division", ["/division", "/org"]],
];
/**
 * Nav hrefs that may own `pathname` through an alias (e.g. `/projects` → Projects, or Overview for
 * admins, who have no Projects item). Used to tell whether a list route is reachable (F-r7-018).
 */
export function aliasAreasFor(pathname: string): readonly string[] {
  return areaAliases.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? [];
}

// Paths whose area is known only once the record has loaded (a task belongs to a project, a KPI
// or My work): the previous area stays current until the page publishes its own (F-r4-072).
// `null`: any previous area; a list: only those (else the URL's alias area). KPI detail stays in
// My work for the PIC who came from there (JR4-04, JR5-01): its route chunk mounts after the shell
// has rendered the new URL, so the alias must not overwrite the previous area meanwhile.
const keepsPreviousArea: readonly [prefix: string, areas: readonly string[] | null][] = [
  ["/tasks/", null],
  ["/kpis/", ["/my-work"]],
];
let previousArea: string | null = null;

const within = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);

/**
 * The role's nav entry that is current (IA-12, IA-13): the longest entry containing the path; else
 * the entry the open detail page declares (useSetOwnedNavArea); else the URL's alias area; else,
 * while a record whose area depends on its data loads, the area of the previous page. One answer
 * for the sidebar, the bottom nav and the top bar.
 */
export function useCurrentNavItem(): NavItem | undefined {
  const { role, me } = useSession();
  const pathname = useLocation({ select: (l) => l.pathname });
  const owned = useOwnedNavArea();
  const nav = navigationFor(role, me?.permissions);
  const items = [...nav.primary, ...nav.secondary, ...nav.installation];
  const byHref = (href: string | null | undefined) =>
    href ? items.find((item) => item.to === href) : undefined;
  let item: NavItem | undefined;
  for (const entry of items) {
    if (!within(pathname, entry.to as string)) continue;
    if (!item || (entry.to as string).length > (item.to as string).length) item = entry;
  }
  item ??= byHref(owned);
  const aliasItem = item
    ? undefined
    : areaAliases
        .find(([prefix]) => pathname.startsWith(prefix))?.[1]
        .map(byHref)
        .find(Boolean);
  const keeps = item ? undefined : keepsPreviousArea.find(([prefix]) => pathname.startsWith(prefix));
  const kept =
    keeps && previousArea && (keeps[1] === null || keeps[1].includes(previousArea))
      ? byHref(previousArea)
      : undefined;
  if (!item && !kept) item = aliasItem;
  // Opened directly (no previous page) or failed to load: My work, where tasks are worked on,
  // when the role has it (F-r6-038: one active item, also in the error state).
  const fromPrevious = !item && keeps ? (kept ?? byHref("/my-work")) : undefined;
  const href = item ? (item.to as string) : null;
  useEffect(() => {
    // Only an area this page determined itself becomes "previous" (never one carried over).
    if (href) previousArea = href;
  }, [href]);
  return item ?? fromPrevious;
}

/**
 * The area of the page the user came from, read once on mount (F-r7-044): a task opened from My
 * work by its assignee stays in My work after it loads instead of switching to its project's area.
 */
export function usePreviousNavArea(): string | null {
  const [area] = useState(() => previousArea);
  return area;
}

/**
 * True when the signed-in role's navigation has the area `to` (display only). Before `/me` has
 * loaded (no role yet) it answers true, so pages don't flash "Page not available".
 */
export function useRoleHasArea(to: string): boolean {
  const { role, me } = useSession();
  if (!role) return true;
  const nav = navigationFor(role, me?.permissions);
  return [...nav.primary, ...nav.secondary, ...nav.installation].some((item) => item.to === to);
}

/** Href of the current nav entry (see useCurrentNavItem): marked current like an active route. */
export const useCurrentNavHref = () => useCurrentNavItem()?.to as string | undefined;

/**
 * Label of the navigation area that contains the current page, for the top bar (IA-13, W-15): a
 * detail or sibling page shows its area ("Projects" above a project, "Organization" above its
 * settings). Undefined outside every area.
 */
export function useAreaLabel(): MessageDescriptor | undefined {
  return useCurrentNavItem()?.label;
}
