import { Suspense } from "react";

import { useSession } from "@/app/session";
import { divisionRowClass } from "@/app/shell/division-label";
import { FoldButton } from "@/app/shell/fold-button";
import { SearchButton } from "@/app/shell/search/search";
import type { AppSpace, ShellViewer } from "@/app/shell/shell-model";
import { SpaceMenu } from "@/app/shell/space-menu";
import { SidebarFooter, SidebarHeader } from "@/components/ui/sidebar";
import { SidebarTimer } from "@/features/time-tracking/shell";
import { lazyWithRetry } from "@/shared/lib/lazy";

const ActiveDivisionPicker = lazyWithRetry(() => import("@/app/shell/active-division-picker"));

function DivisionPlaceholder() {
  return (
    <div aria-hidden="true" className={divisionRowClass}>
      <span className="size-7 shrink-0 rounded-md bg-foreground/10" />
    </div>
  );
}

export function SpacePanel({ space, viewer }: { space: AppSpace; viewer: ShellViewer }) {
  const { me } = useSession();
  if (!me) return null;
  return (
    <div data-space-panel="" className="flex min-w-0 flex-1 flex-col lg:py-2 lg:ps-1">
      <SidebarHeader className="gap-3 pb-1">
        <div className="flex min-h-10 items-center justify-between gap-0.5">
          {me.active_division_id ? (
            <Suspense fallback={<DivisionPlaceholder />}>
              <ActiveDivisionPicker />
            </Suspense>
          ) : (
            <span
              title={me.tenant.name}
              className="min-w-0 truncate px-2 text-sm font-medium text-foreground"
            >
              {me.tenant.name}
            </span>
          )}
          <FoldButton />
        </div>
        <SearchButton />
      </SidebarHeader>
      <SpaceMenu space={space} viewer={viewer} />
      {SidebarTimer ? (
        <SidebarFooter>
          <Suspense fallback={null}>
            <SidebarTimer />
          </Suspense>
        </SidebarFooter>
      ) : null}
    </div>
  );
}
