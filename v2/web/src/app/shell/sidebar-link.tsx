import { useLingui } from "@lingui/react";
import { Link } from "@tanstack/react-router";
import { Suspense, type ComponentProps } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { NavItem } from "@/app/navigation";
import { useCurrentNavHref } from "@/app/shell/use-page-title";

export function ownedLinkProps(owned: boolean) {
  return owned ? ({ "data-status": "active", "aria-current": "page" } as const) : {};
}

export function navLinkActiveOptions(item: NavItem, owned: boolean) {
  return owned ? { exact: item.exact ?? false } : { exact: true, includeSearch: true };
}

export const LazyNavBadge = lazyWithRetry(() => import("@/app/shell/nav-badge"));

export function SidebarLink({
  item,
  ...props
}: { item: NavItem } & Omit<ComponentProps<typeof Link>, "to" | "children">) {
  "use no memo";
  const { i18n } = useLingui();
  const owned = useCurrentNavHref() === item.to;
  const Icon = item.icon;
  return (
    <Link
      {...props}
      {...ownedLinkProps(owned)}
      to={item.to}
      activeOptions={navLinkActiveOptions(item, owned)}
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
  installation: NavItem[];
  installationLabel: string;
  secondaryLabel: string;
};

function renderSidebarLink(item: NavItem) {
  return <SidebarLink item={item} />;
}

export function SidebarNavLists({
  primary,
  secondary,
  installation,
  installationLabel,
  secondaryLabel,
  renderItem = renderSidebarLink,
}: SidebarNavProps & { renderItem?: (item: NavItem) => React.ReactNode }) {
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
