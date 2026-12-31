import { Suspense } from "react";

import { useSession } from "@/app/session";
import { BrandMark } from "@/app/shell/brand-mark";
import { divisionRowClass } from "@/app/shell/division-label";
import { ShellLink } from "@/app/shell/shell-link";
import { homeFor, type ShellViewer } from "@/app/shell/shell-model";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { lazyWithRetry } from "@/shared/lib/lazy";

const ActiveDivisionPicker = lazyWithRetry(() => import("@/app/shell/active-division-picker"));

function DivisionPlaceholder() {
  return (
    <div aria-hidden="true" className={divisionRowClass}>
      <span className="size-7 shrink-0 rounded-md bg-primary" />
    </div>
  );
}

function BrandLink({ viewer }: { viewer: ShellViewer }) {
  const home = homeFor(viewer.tenantRole ?? viewer.activeDivisionRole).to;
  return (
    <ShellLink
      link={{ to: home }}
      className={`${divisionRowClass} outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring`}
    >
      <BrandMark className="size-7 rounded-md text-sm" />
      <span className="truncate group-data-[collapsible=icon]:sr-only">Palemo</span>
    </ShellLink>
  );
}

export function SidebarTop({ viewer }: { viewer: ShellViewer }) {
  const { me } = useSession();
  return (
    <div className="flex min-h-10 items-center justify-between gap-0.5 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1">
      {me?.active_division_id ? (
        <Suspense fallback={<DivisionPlaceholder />}>
          <ActiveDivisionPicker />
        </Suspense>
      ) : (
        <BrandLink viewer={viewer} />
      )}
      <SidebarTrigger className="size-8 text-muted-foreground hover:bg-sidebar-accent" />
    </div>
  );
}
