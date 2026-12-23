import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Fragment, type ReactNode } from "react";

import { BrandMark } from "@/app/shell/brand-mark";
import { railTileClass } from "@/app/shell/rail-tile";
import {
  badgeCountOf,
  badgeText,
  homeFor,
  railGroupsOf,
  railTopOf,
  type BadgeCounts,
  type RailCurrent,
  type ShellItem,
  type ShellItemId,
  type ShellSpace,
  type ShellViewer,
} from "@/app/shell/shell-model";
import { useInboxUnread } from "@/app/shell/inbox-unread";
import { ShellLink } from "@/app/shell/shell-link";

function RailLogo({ to }: { to: ShellItem["to"] }) {
  return (
    <ShellLink to={to} current={null} aria-label="Palemo" className={railTileClass}>
      <BrandMark />
    </ShellLink>
  );
}

function RailBadge({ count }: { count: number }) {
  const label = badgeText(count);
  if (!label) return null;
  return (
    <span
      data-nav-badge
      data-count={label}
      aria-hidden="true"
      className="after:content-[attr(data-count)] absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-sidebar-active-foreground px-1 font-numeric text-[0.625rem]/none font-bold text-sidebar"
    />
  );
}

export function useRailLinkName(item: ShellItem, badge: number): string {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const name = i18n._(item.label);
  const label = badgeText(badge);
  if (!label) return name;
  const text = label;
  return `${name}, ${item.id === "inbox" ? t`${text} unread` : t`${label} waiting`}`;
}

function RailLink({
  item,
  current,
  badge,
}: {
  item: ShellItem;
  current: RailCurrent | null;
  badge: number;
}) {
  const { i18n } = useLingui();
  const name = useRailLinkName(item, badge);
  const Icon = item.icon;
  return (
    <ShellLink
      to={item.to}
      current={current}
      aria-label={name}
      className="press group relative grid w-full justify-items-center gap-0.5 rounded-lg px-0.5 py-1 text-sidebar-foreground outline-none hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-sidebar-ring data-[status=active]:text-sidebar-active-foreground"
    >
      <span className="relative grid h-7 w-11 place-items-center rounded-lg group-hover:bg-sidebar-accent group-data-[status=active]:bg-sidebar-active">
        <Icon aria-hidden="true" className="size-[1.125rem]" />
        <RailBadge count={badge} />
      </span>
      <span className="line-clamp-2 text-center text-[0.6875rem]/tight font-medium break-words group-data-[status=active]:font-semibold">
        {i18n._(item.label)}
      </span>
    </ShellLink>
  );
}

export interface RailProps {
  viewer: ShellViewer;
  space: ShellSpace;
  activeItem: ShellItemId | null;
  activeCurrent: RailCurrent;
  pendingReviews: number;
  divisionPicker: ReactNode;
  divisionTile: ReactNode;
  timer: ReactNode;
  account: ReactNode;
}

export function Rail({
  viewer,
  space,
  activeItem,
  activeCurrent,
  pendingReviews,
  divisionPicker,
  divisionTile,
  timer,
  account,
}: RailProps) {
  const { t } = useLinguiMacro();
  const groups = railGroupsOf(viewer);
  const inbox = useInboxUnread(groups.main.some((item) => item.id === "inbox"));
  const counts: BadgeCounts = { pendingReviews, inboxUnread: inbox.count };
  const top = railTopOf(viewer, space);
  const home = homeFor(viewer.tenantRole ?? viewer.activeDivisionRole).to;
  const labelled = [
    { key: "main", label: t`Main`, items: groups.main },
    { key: "more", label: t`More`, items: groups.more },
    { key: "installation", label: t`Installation`, items: groups.installation },
  ].filter((group) => group.items.length > 0);
  return (
    <div
      data-sidebar-surface
      data-shell-rail
      className="flex h-full w-[5.25rem] shrink-0 flex-col items-center gap-3 bg-sidebar px-1 pt-4 pb-3 text-sidebar-foreground"
    >
      {top === "division-picker" ? (
        divisionPicker
      ) : top === "division-tile" ? (
        divisionTile
      ) : (
        <RailLogo to={home} />
      )}
      <nav
        aria-label={t`Main`}
        className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto [scrollbar-width:none]"
      >
        {labelled.map((group, index) => (
          <Fragment key={group.key}>
            {index > 0 ? (
              <div aria-hidden="true" className="mx-2 border-t border-sidebar-border" />
            ) : null}
            <ul aria-label={index > 0 ? group.label : undefined} className="grid gap-0.5">
              {group.items.map((item) => (
                <li key={item.id}>
                  <RailLink
                    item={item}
                    current={item.id === activeItem ? activeCurrent : null}
                    badge={badgeCountOf(item.id, counts)}
                  />
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
      </nav>
      <div className="grid w-full justify-items-center gap-1 border-t border-sidebar-border pt-3">
        {timer}
        {account}
      </div>
    </div>
  );
}
