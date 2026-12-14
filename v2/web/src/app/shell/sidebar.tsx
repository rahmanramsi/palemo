import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { Suspense, useEffect } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { navigationFor } from "@/app/navigation";
import { storageKeys, writePreference } from "@/app/preferences-storage";
import { useSession } from "@/app/session";
import { BrandMark } from "@/app/shell/brand-mark";
import { SidebarAccountMenu } from "@/app/shell/lazy-menus";
import { SidebarNavLists } from "@/app/shell/sidebar-link";
import { MD_QUERY, useMediaQuery } from "@/shared/overlays/use-media-query";

// Tooltips only matter on the md–lg icon rail; loaded after first paint, and never below md.
const SidebarTooltipNav = lazyWithRetry(() => import("@/app/shell/sidebar-tooltip-nav"));

/**
 * Desktop sidebar (UX §4.1): icon rail from md, full 248px (15.5rem) from lg. The account menu
 * sits at its bottom (owner decision 2026-12-13, PLAN §4 "Shell aplikasi"); phones keep it in the
 * top bar and the More sheet.
 */
export function Sidebar() {
  // Re-rendered only with the shell (session, breakpoint, language): compiler memoization would
  // only add entry chunk bytes (bundle budget), like SidebarNavLists.
  "use no memo";
  const { t } = useLinguiMacro();
  const { role, me } = useSession();
  const nav = navigationFor(role, me?.permissions);
  const isDesktop = useMediaQuery(MD_QUERY);
  // The boot skeleton's nav rows and page shape on the next load (index.html, theme-init.js,
  // D-25, F-r8-010): "<role>:<primary>,<secondary>,<installation>". Counts only, no tenant data.
  const bootNav = role
    ? `${role}:${nav.primary.length},${nav.secondary.length},${nav.installation.length}`
    : "";
  useEffect(() => {
    if (bootNav) writePreference(storageKeys.bootNav, bootNav);
  }, [bootNav]);
  const lists = {
    primary: nav.primary,
    secondary: nav.secondary,
    installation: nav.installation,
    installationLabel: t`Installation`,
    secondaryLabel: t`More`,
  };
  const plain = <SidebarNavLists {...lists} />;
  return (
    <aside
      // Named landmark: a page's own <aside> (detail side panel) must not read the same (F: landmark-unique).
      aria-label={t`Sidebar`}
      data-sidebar-surface
      className="sticky top-0 hidden h-dvh flex-col bg-sidebar bg-(image:--sidebar-gradient) px-3 pt-6 pb-4 text-sidebar-foreground md:flex lg:px-5 lg:pt-[26px]"
    >
      <Link to="/" className="mb-6 flex items-center gap-3 rounded-lg lg:mb-8 lg:px-1">
        <BrandMark className="mx-auto lg:mx-0" />
        <span className="sr-only min-w-0 lg:not-sr-only lg:grid">
          <span className="font-heading text-base font-bold text-sidebar-active-foreground">
            Palemo
          </span>
        </span>
      </Link>
      <nav aria-label={t`Main`} className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1">
        {isDesktop ? (
          <Suspense fallback={plain}>
            <SidebarTooltipNav {...lists} />
          </Suspense>
        ) : (
          plain
        )}
      </nav>
      {isDesktop ? (
        <div className="mt-3 border-t border-sidebar-border pt-3">
          <SidebarAccountMenu />
        </div>
      ) : null}
    </aside>
  );
}
