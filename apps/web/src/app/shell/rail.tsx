import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import {
  cloneElement,
  Suspense,
  useState,
  type Dispatch,
  type MouseEvent,
  type SetStateAction,
} from "react";

import { useSession } from "@/app/session";
import { Account } from "@/app/shell/account";
import { navigateWithinLayers } from "@/app/shell/back-layers";
import { useBadgeCounts } from "@/app/shell/badge-counts";
import { BrandMark } from "@/app/shell/brand-mark";
import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { NotificationsBell } from "@/app/shell/notifications/bell";
import { railButtonClass } from "@/app/shell/rail-button";
import { RailSearchButton } from "@/app/shell/search/search";
import { ShellLink, type ShellLinkProps } from "@/app/shell/shell-link";
import {
  appHomeOf,
  appSpacesOf,
  hasInbox,
  spaceInfo,
  spaceWaits,
  type AppSpace,
  type BadgeCounts,
  type ShellViewer,
} from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { useSpaceFlyout, type SpaceFlyoutComponent } from "@/app/shell/use-space-flyout";
import { spaceLink } from "@/app/shell/spaces/address";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { useSidebar } from "@/components/ui/sidebar";
import { isPlainClick } from "@/shared/lib/plain-click";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";

const ActiveDivisionPicker = lazyWithRetry(() => import("@/app/shell/active-division-picker"));

const spaceClass =
  "relative mx-auto grid size-10 place-items-center rounded-lg outline-none select-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset pointer-coarse:size-11";

function useSpaceClick(space: AppSpace, link: ReturnType<typeof spaceLink>, shown: boolean) {
  const router = useRouter();
  const { active } = useShellState();
  const { open, setOpen, isMobile } = useSidebar();
  const onThisSpace = shown && active.space === space;
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    if (!isMobile) {
      if (onThisSpace) event.preventDefault();
      setOpen(onThisSpace ? !open : true);
      return;
    }
    event.preventDefault();
    if (onThisSpace) return;
    const button = event.currentTarget;
    claimNavigationFocus(() => button);
    void navigateWithinLayers(router, link);
  };
}

function SpaceButton({
  space,
  viewer,
  counts,
  flying,
  onFlying,
  Flyout,
}: {
  space: AppSpace;
  viewer: ShellViewer;
  counts: BadgeCounts;
  flying: AppSpace | null;
  onFlying: Dispatch<SetStateAction<AppSpace | null>>;
  Flyout: SpaceFlyoutComponent | null;
}) {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const router = useRouter();
  const { space: shownSpace, active, memory } = useShellState();
  const { open, isMobile } = useSidebar();
  const shown = shownSpace === space;
  const waiting = !shown && spaceWaits(viewer, space, counts);
  const link = spaceLink(router, viewer, space, memory, counts.actualsToFill);
  const onClick = useSpaceClick(space, link, shown);
  const { label, icon: Icon } = spaceInfo[space];
  const name = i18n._(label);
  const folds = shown && active.space === space && !isMobile;
  const tooltip = flying ? undefined : name;
  const linkProps: ShellLinkProps = {
    link,
    current: shown ? "true" : null,
    "aria-expanded": folds ? open : undefined,
    "aria-label": waiting ? t`${name}, items waiting` : name,
    onClick: (event) => {
      onFlying(null);
      onClick(event);
    },
    className: cn(
      spaceClass,
      shown
        ? "bg-foreground/15 text-foreground"
        : "text-muted-foreground hover:bg-foreground/7 hover:text-foreground",
    ),
  };
  const face = (
    <>
      <Icon aria-hidden="true" className="size-5" strokeWidth={shown ? 2.5 : 2} />
      {waiting ? (
        <WaitingDot className="end-1 top-1 ring-sidebar pointer-coarse:end-1.5 pointer-coarse:top-1.5" />
      ) : null}
    </>
  );
  if (!Flyout) {
    return (
      <ShellLink {...linkProps} data-space-link={space} data-sidebar-tooltip={tooltip}>
        {face}
      </ShellLink>
    );
  }
  return (
    <Flyout
      space={space}
      viewer={viewer}
      trigger={<ShellLink {...linkProps} data-space-link={space} data-sidebar-tooltip={tooltip} />}
      folded={!open && !isMobile}
      open={flying === space}
      quick={flying !== null}
      onOpenChange={(next) =>
        onFlying((current) => (next ? space : current === space ? null : current))
      }
    >
      {face}
    </Flyout>
  );
}

export function Rail({ viewer }: { viewer: ShellViewer }) {
  const { t } = useLingui();
  const { me } = useSession();
  const { open, isMobile } = useSidebar();
  const counts = useBadgeCounts(viewer);
  const [flying, setFlying] = useState<AppSpace | null>(null);
  const folded = !open && !isMobile;
  const Flyout = useSpaceFlyout();
  if (!folded && flying) setFlying(null);
  return (
    <div
      data-rail=""
      className="flex w-14 shrink-0 flex-col items-center border-e border-sidebar-border bg-foreground/5 pt-4 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] max-lg:pt-2.5"
    >
      <ShellLink
        link={appHomeOf(viewer)}
        aria-label="Palemo"
        data-sidebar-tooltip="Palemo"
        className="grid size-10 shrink-0 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring pointer-coarse:size-11"
      >
        <BrandMark className="size-8" />
      </ShellLink>
      <nav
        aria-label={t`Spaces`}
        className="no-scrollbar min-h-0 w-full flex-1 overflow-y-auto pt-3"
      >
        <ul className="grid gap-1">
          {appSpacesOf(viewer).map((space) => (
            <li key={space}>
              <SpaceButton
                space={space}
                viewer={viewer}
                counts={counts}
                flying={flying}
                onFlying={setFlying}
                Flyout={Flyout}
              />
            </li>
          ))}
        </ul>
      </nav>
      <div className="grid shrink-0 justify-items-center gap-1 pt-2">
        {folded ? <RailSearchButton /> : null}
        {folded && me?.active_division_id ? (
          <Suspense fallback={<span aria-hidden="true" className={railButtonClass} />}>
            <ActiveDivisionPicker compact />
          </Suspense>
        ) : null}
        {hasInbox(viewer) ? <NotificationsBell /> : null}
        <Account compact />
      </div>
    </div>
  );
}
