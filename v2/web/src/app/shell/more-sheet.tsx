// Phone "More" sheet (lazy chunk: loaded on first open from bottom-nav.tsx).
import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { msg } from "@lingui/core/macro";
import { LogOutIcon, MonitorSmartphoneIcon, SettingsIcon } from "lucide-react";
import { Suspense, useRef, useState, type ReactNode, type RefObject } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { NavItem } from "@/app/navigation";
import { ownedLinkProps } from "@/app/shell/sidebar-link";
import { useCurrentNavHref } from "@/app/shell/use-page-title";
import { useSignOut } from "@/app/sign-out";
import { OpenPagesList } from "@/app/workspace-tabs/open-pages-list";
import { UserAvatar, useUserSummary } from "@/app/shell/user-summary";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { cn } from "@/shared/lib/utils";

const SignOutAllDialog = lazyWithRetry(() => import("@/app/shell/sign-out-all-dialog"));

// Removed from production builds (import.meta.env.DEV is statically false there).
const DevPreviewControls = import.meta.env.DEV
  ? lazyWithRetry(() =>
      import("@/app/shell/dev-preview").then((m) => ({ default: m.DevPreviewControls })),
    )
  : null;

const settingsLabel = msg`My settings`;

/** One row look for links and buttons in the sheet: same indent, icon size and height (F-r8-035). */
const rowClass =
  "press flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium";

function NavList({
  items,
  onNavigate,
  children,
}: {
  items: NavItem[];
  onNavigate: () => void;
  /** Extra `<li>` rows (account actions) after the links, in the same list. */
  children?: ReactNode;
}) {
  const { i18n } = useLingui();
  const current = useCurrentNavHref();
  return (
    <ul className="grid gap-0.5">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.id}>
            <Link
              {...ownedLinkProps(current === item.to)}
              to={item.to}
              onClick={onNavigate}
              activeOptions={{ exact: item.exact ?? false }}
              className={cn(
                rowClass,
                "data-[status=active]:bg-accent data-[status=active]:font-semibold data-[status=active]:text-accent-foreground",
              )}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              {i18n._(item.label)}
            </Link>
          </li>
        );
      })}
      {children}
    </ul>
  );
}

/**
 * Order: the role's other areas, the installation group, the open pages, then the account
 * (settings, sign-out).
 */
export default function MoreSheet({
  open,
  onOpenChange,
  secondary,
  installation,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  secondary: NavItem[];
  installation: NavItem[];
  returnFocusTo: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useLinguiMacro();
  const user = useUserSummary();
  const signOut = useSignOut();
  const [confirmAll, setConfirmAll] = useState(false);
  // Ghost-click guard: a fast second tap on "More" lands inside the sheet. The content ignores pointer
  // input until the enter transition has finished (keyboard and screen readers are unaffected), and
  // the sheet keeps a control-free footer as tall as the bottom nav, so nothing sits under the trigger.
  const [settled, setSettled] = useState(false);
  // Closed by choosing a page: focus goes to the page's <h1> (the shell moves it to the new page's
  // heading once the route resolves, UX §5.2), not back to "More" (JR5-08).
  const navigated = useRef(false);
  const navigate = () => {
    navigated.current = true;
    onOpenChange(false);
  };
  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) setSettled(false);
          onOpenChange(next);
        }}
        onOpenChangeComplete={setSettled}
      >
        <SheetContent
          side="bottom"
          finalFocus={() => {
            // Read once per close: the sheet is opened by the bottom nav, not through onOpenChange.
            const toHeading = navigated.current;
            navigated.current = false;
            return toHeading
              ? (document.getElementById(PAGE_HEADING_ID) ?? true)
              : returnFocusTo.current;
          }}
          className="max-h-[85dvh] gap-0 rounded-t-xl pb-[calc(var(--shell-bottom-nav-h)+env(safe-area-inset-bottom,0px))]"
        >
          <SheetHeader className="pe-14">
            <SheetTitle>{t`More`}</SheetTitle>
          </SheetHeader>
          <div
            // pt-1: room for the first link's focus ring inside the scroll box (not clipped).
            className="grid gap-6 overflow-y-auto overscroll-contain px-4 pt-1 pb-2 data-[settled=false]:pointer-events-none"
            data-settled={settled}
          >
            {secondary.length > 0 ? (
              <nav aria-label={t`More pages`}>
                <NavList items={secondary} onNavigate={navigate} />
              </nav>
            ) : null}
            {installation.length > 0 ? (
              // Set apart like the sidebar groups: a divider and a screen-reader name (F-r3-023).
              <nav aria-labelledby="more-installation" className="grid gap-1.5 border-t pt-6">
                <p id="more-installation" className="sr-only">
                  {t`Installation`}
                </p>
                <NavList items={installation} onNavigate={navigate} />
              </nav>
            ) : null}
            {/* Open pages (workspace tabs, WT-9): the phone counterpart of the lg strip. */}
            <OpenPagesList onNavigate={navigate} rowClass={rowClass} />
            <section aria-label={t`Account`} className="grid gap-2 border-t pt-6">
              <div className="flex min-w-0 items-start gap-3 px-3 pb-2">
                <UserAvatar text={user.initials} />
                <div className="grid min-w-0">
                  <span className="font-semibold [overflow-wrap:anywhere]">{user.name}</span>
                  {user.email ? (
                    <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
                      {user.email}
                    </span>
                  ) : null}
                  {user.roleText ? (
                    <span className="text-xs text-muted-foreground">{user.roleText}</span>
                  ) : null}
                </div>
              </div>
              <NavList
                items={[
                  { id: "settings", to: "/settings", label: settingsLabel, icon: SettingsIcon },
                ]}
                onNavigate={navigate}
              >
                {user.signedIn ? (
                  <>
                    <li>
                      <button
                        type="button"
                        className={cn(rowClass, "hover:bg-muted disabled:opacity-50")}
                        disabled={signOut.isPending}
                        onClick={() => signOut.mutate("this_device")}
                      >
                        <LogOutIcon aria-hidden="true" className="size-5 shrink-0" />
                        {t`Sign out`}
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        className={cn(rowClass, "hover:bg-muted disabled:opacity-50")}
                        disabled={signOut.isPending}
                        onClick={() => {
                          // Close the sheet first: the confirmation never stacks on top of it.
                          onOpenChange(false);
                          setConfirmAll(true);
                        }}
                      >
                        <MonitorSmartphoneIcon aria-hidden="true" className="size-5 shrink-0" />
                        {t`Sign out of all devices`}
                      </button>
                    </li>
                  </>
                ) : null}
              </NavList>
            </section>
            {DevPreviewControls ? (
              <Suspense fallback={null}>
                <DevPreviewControls />
              </Suspense>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
      {confirmAll ? (
        <Suspense fallback={null}>
          <SignOutAllDialog open={confirmAll} onOpenChange={setConfirmAll} />
        </Suspense>
      ) : null}
    </>
  );
}
