import type { ReactElement, ReactNode } from "react";

import type { AppSpace, ShellViewer } from "@/app/shell/shell-model";
import { SpaceMenu, useSpaceGroupsScope } from "@/app/shell/space-menu";
import SpaceGroups from "@/app/shell/work-groups";
import { useSpaceGroupsReady } from "@/app/shell/work-groups-ready";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isPlainClick } from "@/shared/lib/plain-click";

const HOVER_DELAY_MS = 250;
const CLOSE_DELAY_MS = 150;

const menuIsOpen = () => document.querySelector('[data-slot="context-menu-content"]') !== null;

export function SpaceFlyout({
  space,
  viewer,
  trigger,
  folded,
  open,
  quick,
  onOpenChange,
  children,
}: {
  space: AppSpace;
  viewer: ShellViewer;
  trigger: ReactElement;
  folded: boolean;
  open: boolean;
  quick: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const groupsScope = useSpaceGroupsScope(space, viewer);
  const groupsReady = useSpaceGroupsReady(folded ? groupsScope : null, space);
  const enabled = folded && (groupsScope === null || groupsReady);
  return (
    <Popover
      open={enabled && open}
      onOpenChange={(next, details) => {
        const opensByHover = details.reason === "trigger-hover";
        if ((next && !opensByHover) || (!next && opensByHover && menuIsOpen())) {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <PopoverTrigger
        nativeButton={false}
        openOnHover={enabled}
        delay={quick ? 0 : HOVER_DELAY_MS}
        closeDelay={CLOSE_DELAY_MS}
        render={trigger}
        role={undefined}
        aria-haspopup={undefined}
        data-sidebar-tooltip-on={enabled ? "focus" : undefined}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        data-space-flyout=""
        side="right"
        align="start"
        sideOffset={2}
        initialFocus={false}
        finalFocus={false}
        onClick={(event) => {
          if (!isPlainClick(event) || !(event.target instanceof Element)) return;
          if (event.target.closest("a[href], [role=menuitem]")) onOpenChange(false);
        }}
        className="max-h-[min(36rem,var(--available-height))] w-60 gap-0 overflow-hidden bg-sidebar p-0 text-sidebar-foreground transition-none"
      >
        <SpaceMenu space={space} viewer={viewer} Groups={SpaceGroups} />
      </PopoverContent>
    </Popover>
  );
}
