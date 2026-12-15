import { useLingui } from "@lingui/react";
import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { msg } from "@lingui/core/macro";
import { LogOutIcon, MonitorSmartphoneIcon, SettingsIcon } from "lucide-react";
import { Suspense, useRef, useState, type ReactNode, type RefObject } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { NavItem } from "@/app/navigation";
import { usePreferences } from "@/app/preferences";
import { themeModes } from "@/app/preferences-storage";
import { ChoiceGroup } from "@/app/shell/choice-group";
import { themeLabels } from "@/app/shell/preference-labels";
import { navLinkActiveOptions, ownedLinkProps } from "@/app/shell/sidebar-link";
import { useCurrentNavHref } from "@/app/shell/use-page-title";
import { useSignOut } from "@/app/sign-out";
import { OpenPagesList } from "@/app/workspace-tabs/open-pages-list";
import { UserAvatar, useUserSummary } from "@/app/shell/user-summary";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { cn } from "@/shared/lib/utils";

const SignOutAllDialog = lazyWithRetry(() => import("@/app/shell/sign-out-all-dialog"));

const DevPreviewControls = import.meta.env.DEV
  ? lazyWithRetry(() =>
      import("@/app/shell/dev-preview").then((m) => ({ default: m.DevPreviewControls })),
    )
  : null;

const settingsLabel = msg`My settings`;

function ThemeChoices() {
  const { i18n } = useLingui();
  const { t } = useLinguiMacro();
  const { themeMode, setThemeMode } = usePreferences();
  return (
    <ChoiceGroup
      label={t`Theme`}
      value={themeMode}
      options={themeModes.map((mode) => ({ value: mode, label: i18n._(themeLabels[mode]) }))}
      onChange={setThemeMode}
    />
  );
}

const rowClass =
  "press flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium";

function NavList({
  items,
  onNavigate,
  children,
}: {
  items: NavItem[];
  onNavigate: () => void;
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
              activeOptions={navLinkActiveOptions(item, current === item.to)}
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
  const [ghostClickGuardSettled, setGhostClickGuardSettled] = useState(false);
  const closedByChoosingPage = useRef(false);
  const navigate = () => {
    closedByChoosingPage.current = true;
    onOpenChange(false);
  };
  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) setGhostClickGuardSettled(false);
          onOpenChange(next);
        }}
        onOpenChangeComplete={setGhostClickGuardSettled}
      >
        <SheetContent
          side="bottom"
          finalFocus={() => {
            const focusPageHeading = closedByChoosingPage.current;
            closedByChoosingPage.current = false;
            return focusPageHeading
              ? (document.getElementById(PAGE_HEADING_ID) ?? true)
              : returnFocusTo.current;
          }}
          className="max-h-[85dvh] gap-0 rounded-t-xl pb-[calc(var(--shell-bottom-nav-h)+env(safe-area-inset-bottom,0px))]"
        >
          <SheetHeader className="pe-14">
            <SheetTitle>{t`More`}</SheetTitle>
          </SheetHeader>
          <div
            className="grid gap-6 overflow-y-auto overscroll-contain px-4 pt-1 pb-2 data-[settled=false]:pointer-events-none"
            data-settled={ghostClickGuardSettled}
          >
            {secondary.length > 0 ? (
              <nav aria-label={t`More pages`}>
                <NavList items={secondary} onNavigate={navigate} />
              </nav>
            ) : null}
            {installation.length > 0 ? (
              <nav aria-labelledby="more-installation" className="grid gap-1.5 border-t pt-6">
                <p id="more-installation" className="sr-only">
                  {t`Installation`}
                </p>
                <NavList items={installation} onNavigate={navigate} />
              </nav>
            ) : null}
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
              <ThemeChoices />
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
