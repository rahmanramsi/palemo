import { useLingui } from "@lingui/react";
import { Link } from "@tanstack/react-router";
import { Suspense, type ComponentProps } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { NavItem } from "@/app/navigation";
import { useCurrentNavHref } from "@/app/shell/use-page-title";

/**
 * The router's active-link attributes for the entry that owns the open detail record (IA-13), set
 * as props: the Link overwrites them with the same values when its own route is active.
 */
export function ownedLinkProps(owned: boolean) {
  return owned ? ({ "data-status": "active", "aria-current": "page" } as const) : {};
}

/** Pending-review count of the Reviews item (sidebar and bottom nav), lazy: see nav-badge.tsx. */
export const LazyNavBadge = lazyWithRetry(() => import("@/app/shell/nav-badge"));

/**
 * One sidebar nav link (UX §4.1). Legacy density: items 11×12px padding, 9px radius;
 * active = tone fill + 2px leading indicator (not colour only). Label is visually hidden on the
 * md–lg icon rail; the tooltip (lazy, see sidebar-tooltip-nav.tsx) shows it on hover/focus there.
 */
export function SidebarLink({
  item,
  ...props
}: { item: NavItem } & Omit<ComponentProps<typeof Link>, "to" | "children">) {
  // Re-rendered only with the shell: compiler memoization would only add entry bytes (budget).
  "use no memo";
  const { i18n } = useLingui();
  const owned = useCurrentNavHref() === item.to;
  const Icon = item.icon;
  return (
    <Link
      {...props}
      {...ownedLinkProps(owned)}
      to={item.to}
      activeOptions={{ exact: item.exact ?? false }}
      className="press relative flex min-h-11 items-center justify-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[status=active]:bg-sidebar-active data-[status=active]:font-semibold data-[status=active]:text-sidebar-active-foreground data-[status=active]:before:absolute data-[status=active]:before:inset-y-2 data-[status=active]:before:start-0 data-[status=active]:before:w-0.5 data-[status=active]:before:rounded-full data-[status=active]:before:bg-current lg:justify-start"
    >
      <Icon aria-hidden="true" className="size-[1.125rem] shrink-0" />
      <span className="min-w-0 md:max-lg:sr-only">{i18n._(item.label)}</span>
      <Suspense>
        <LazyNavBadge id={item.id} />
      </Suspense>
    </Link>
  );
}

export type SidebarNavProps = {
  primary: NavItem[];
  secondary: NavItem[];
  /** Installation group (platform admins): after the work areas. */
  installation: NavItem[];
  installationLabel: string;
  /** Name of the secondary group (the phone's "More" sheet holds the same items). */
  secondaryLabel: string;
};

function renderSidebarLink(item: NavItem) {
  return <SidebarLink item={item} />;
}

/** Nav lists; `renderItem` lets the lazy tooltip variant wrap each link. */
export function SidebarNavLists({
  primary,
  secondary,
  installation,
  installationLabel,
  secondaryLabel,
  renderItem = renderSidebarLink,
}: SidebarNavProps & { renderItem?: (item: NavItem) => React.ReactNode }) {
  // A short static list that re-renders only with the shell: memoizing it would add about 0.1 kB
  // gzip of compiler output to the entry chunk for no measurable gain (bundle budget).
  "use no memo";
  const list = (items: NavItem[], labelledBy?: string) => (
    <ul aria-labelledby={labelledBy} className="grid gap-1">
      {items.map((item) => (
        <li key={item.id}>{renderItem(item)}</li>
      ))}
    </ul>
  );
  const group = "mt-4 grid gap-1 border-t border-sidebar-border pt-4";
  return (
    <>
      {list(primary)}
      {/* Groups below the first are set apart the same way: a divider, and a name for screen
          readers only. No group carries a visible heading (F-r3-023: all or none). */}
      {secondary.length > 0 ? (
        <div className={group}>
          <p id="nav-secondary" className="sr-only">
            {secondaryLabel}
          </p>
          {list(secondary, "nav-secondary")}
        </div>
      ) : null}
      {installation.length > 0 ? (
        <div className={group}>
          <p id="nav-installation" data-nav-group-label className="sr-only">
            {installationLabel}
          </p>
          {list(installation, "nav-installation")}
        </div>
      ) : null}
    </>
  );
}
