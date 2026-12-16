import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Link, useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { EllipsisIcon } from "lucide-react";
import { Suspense, useRef, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { navigationFor, phoneNavigation, type NavItem } from "@/app/navigation";
import { useSession } from "@/app/session";
import { LazyNavBadge, navLinkActiveOptions, ownedLinkProps } from "@/app/shell/sidebar-link";
import { useCurrentNavHref } from "@/app/shell/use-page-title";

const MoreSheet = lazyWithRetry(() => import("@/app/shell/more-sheet"));

const itemClass =
  "press flex h-(--shell-bottom-nav-h) flex-col items-center justify-start gap-0.5 px-1 pt-1.5 text-center text-xs leading-tight font-medium text-muted-foreground max-[22.5rem]:text-[0.6875rem] max-[22.5rem]:tracking-tight";
const labelClass = "line-clamp-2 max-w-full text-balance hyphens-none";
const pillClass = "relative grid h-6 w-12 shrink-0 place-items-center rounded-full";

export function BottomNav() {
  const { t } = useLinguiMacro();
  const { role, me } = useSession();
  const nav = navigationFor(role, me?.permissions);
  const phone = phoneNavigation(nav);
  const pathname = useLocation({ select: (location) => location.pathname });
  const owned = useCurrentNavHref();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const [keptMountedForCloseAnimation, setKeptMountedForCloseAnimation] = useState(false);
  const moreOpen = openedOn === pathname;
  const moreItems = [...phone.more, ...nav.installation, { to: "/settings" }];
  const ownedByPrimary = phone.bar.some((item) => item.to === owned);
  const moreActive =
    !ownedByPrimary &&
    moreItems.some(
      (item) => pathname === item.to || pathname.startsWith(`${item.to}/`) || item.to === owned,
    );
  return (
    <nav
      aria-label={t`Main`}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom,0px)] md:hidden"
    >
      <ul className="flex">
        {phone.bar.map((item) => (
          <BottomNavItem key={item.id} item={item} owned={item.to === owned} />
        ))}
        <li className="flex-auto">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-current={moreActive ? "page" : undefined}
            onPointerDown={() => void MoreSheet.preload()}
            onFocus={() => void MoreSheet.preload()}
            onClick={() => {
              setKeptMountedForCloseAnimation(true);
              setOpenedOn(moreOpen ? null : pathname);
            }}
            className={cn(itemClass, "w-full", moreActive && "font-bold text-tone-text")}
          >
            <span className={cn(pillClass, moreActive && "bg-accent")}>
              <EllipsisIcon aria-hidden="true" className="size-5" />
            </span>
            <span className={labelClass}>{t`More`}</span>
          </button>
          {keptMountedForCloseAnimation ? (
            <Suspense fallback={null}>
              <MoreSheet
                open={moreOpen}
                onOpenChange={(open) => setOpenedOn(open ? pathname : null)}
                secondary={phone.more}
                installation={nav.installation}
                returnFocusTo={triggerRef}
              />
            </Suspense>
          ) : null}
        </li>
      </ul>
    </nav>
  );
}

function BottomNavItem({ item, owned }: { item: NavItem; owned: boolean }) {
  "use no memo";
  const { i18n } = useLingui();
  const Icon = item.icon;
  return (
    <li className="flex-auto">
      <Link
        {...ownedLinkProps(owned)}
        to={item.to}
        activeOptions={navLinkActiveOptions(item, owned)}
        className={cn(
          itemClass,
          "group data-[status=active]:font-bold data-[status=active]:text-tone-text",
        )}
      >
        <span className={cn("order-1", labelClass)}>{i18n._(item.label)}</span>
        <span className={cn(pillClass, "group-data-[status=active]:bg-accent")}>
          <Icon aria-hidden="true" className="size-5" />
          <Suspense>
            <LazyNavBadge id={item.id} bar />
          </Suspense>
        </span>
      </Link>
    </li>
  );
}

export default BottomNav;
