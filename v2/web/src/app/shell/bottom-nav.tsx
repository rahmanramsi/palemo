import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Link, useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { EllipsisIcon } from "lucide-react";
import { Suspense, useRef, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { navigationFor, type NavItem } from "@/app/navigation";
import { useSession } from "@/app/session";
import { LazyNavBadge, ownedLinkProps } from "@/app/shell/sidebar-link";
import { useCurrentNavHref } from "@/app/shell/use-page-title";

// The sheet (Base UI Dialog + preferences + sign-out) is a separate chunk, fetched on first
// intent (pointer down / focus) and rendered on first open.
const MoreSheet = lazyWithRetry(() => import("@/app/shell/more-sheet"));

// Shared by nav items and the "More" trigger: fixed 64px, icon + label always, active = pill +
// bold + aria-current (never colour only, WCAG 1.4.1). The label is the sidebar's and the <h1>'s
// (W-15, F-r6-012): columns take their label's width and share the rest; a label that doesn't fit
// one line wraps to a second inside the fixed bar height (6 + pill 24 + 2 + two 15 px lines ≤ 64 px);
// items align to the top, so every pill sits on one line whether its label has one or two lines,
// nothing shifts and the whole column stays the ≥ 44 px target. Labels wrap only between words
// (F-r7-008): a column is never narrower than its longest word (no min-w-0, no break-words), and
// below 360 px the bar's labels are one step smaller and tighter so "Ringkasan", "Organisasi" and
// "Lainnya" still fit five columns at 320 px.
const itemClass =
  "press flex h-(--shell-bottom-nav-h) flex-col items-center justify-start gap-0.5 px-1 pt-1.5 text-center text-xs leading-tight font-medium text-muted-foreground max-[22.5rem]:text-[0.6875rem] max-[22.5rem]:tracking-tight";
const labelClass = "line-clamp-2 max-w-full text-balance hyphens-none";
const pillClass = "relative grid h-6 w-12 shrink-0 place-items-center rounded-full";

/** Phone navigation (below md): fixed bottom bar with the role's primary items + "More". */
export function BottomNav() {
  const { t } = useLinguiMacro();
  const { role, me } = useSession();
  const nav = navigationFor(role, me?.permissions);
  const pathname = useLocation({ select: (location) => location.pathname });
  const owned = useCurrentNavHref();
  const triggerRef = useRef<HTMLButtonElement>(null);
  // The sheet belongs to the page it was opened on: any route change (link, Back/Forward,
  // redirect) closes it, without an effect, by deriving `open` from the current pathname.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  // Stays mounted after the first open so the close animation can run.
  const [mounted, setMounted] = useState(false);
  const moreOpen = openedOn === pathname;
  // Personal settings (/settings) open from "More" too; so does a detail record owned by an area
  // in the sheet (IA-12, IA-13).
  const moreActive = [...nav.secondary, ...nav.installation, { to: "/settings" }].some(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`) || item.to === owned,
  );
  return (
    <nav
      aria-label={t`Main`}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom,0px)] md:hidden"
    >
      <ul className="flex">
        {nav.primary.map((item) => (
          <BottomNavItem key={item.id} item={item} owned={item.to === owned} />
        ))}
        <li className="flex-auto">
          <button
            ref={triggerRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            // The one active bottom-nav item while the page belongs to the sheet (IA-12,
            // F-r5-013): state in the accessibility tree, not only the pill.
            aria-current={moreActive ? "page" : undefined}
            onPointerDown={() => void MoreSheet.preload()}
            onFocus={() => void MoreSheet.preload()}
            onClick={() => {
              setMounted(true);
              setOpenedOn(moreOpen ? null : pathname);
            }}
            className={cn(itemClass, "w-full", moreActive && "font-bold text-tone-text")}
          >
            <span className={cn(pillClass, moreActive && "bg-accent")}>
              <EllipsisIcon aria-hidden="true" className="size-5" />
            </span>
            <span className={labelClass}>{t`More`}</span>
          </button>
          {mounted ? (
            <Suspense fallback={null}>
              <MoreSheet
                open={moreOpen}
                onOpenChange={(open) => setOpenedOn(open ? pathname : null)}
                secondary={nav.secondary}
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
  // Static per role, re-rendered only with the shell: compiler memoization would only add entry
  // chunk bytes (bundle budget), like SidebarNavLists.
  "use no memo";
  const { i18n } = useLingui();
  const Icon = item.icon;
  return (
    <li className="flex-auto">
      <Link
        {...ownedLinkProps(owned)}
        to={item.to}
        activeOptions={{ exact: item.exact ?? false }}
        className={cn(
          itemClass,
          "group data-[status=active]:font-bold data-[status=active]:text-tone-text",
        )}
      >
        {/* Label first in the DOM (order-1 puts it under the pill), so the name reads
            "Reviews, 12 waiting for review". */}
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
