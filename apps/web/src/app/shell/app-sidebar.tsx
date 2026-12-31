import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, type MouseEvent } from "react";

import { useSession } from "@/app/session";
import { Account } from "@/app/shell/account";
import { leaveLayersByLink, useBackCloses } from "@/app/shell/back-layers";
import { NavMenu } from "@/app/shell/nav-menu";
import { NotificationsBell } from "@/app/shell/notifications/bell";
import { SearchButton } from "@/app/shell/search/search";
import { hasInbox, hasWork } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { SidebarTop } from "@/app/shell/sidebar-top";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";
import { SidebarTimer } from "@/features/time-tracking/shell";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { isPlainClick } from "@/shared/lib/plain-click";

const WorkGroups = lazyWithRetry(() => import("@/app/shell/work-groups"));

export function AppSidebar() {
  const { t } = useLingui();
  const { me } = useSession();
  const { viewer } = useShellState();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const router = useRouter();
  const leftForPage = useRef(false);
  useBackCloses(isMobile && openMobile, () => setOpenMobile(false));

  useEffect(() => {
    if (!openMobile) return;
    leftForPage.current = false;
    return router.subscribe("onBeforeLoad", (event) => {
      if (!event.pathChanged) return;
      leftForPage.current = true;
      setOpenMobile(false);
    });
  }, [openMobile, router, setOpenMobile]);

  const closeAfterLink = (event: MouseEvent) => {
    if (!openMobile || !isPlainClick(event) || !(event.target instanceof Element)) return;
    if (!event.target.closest("a[href]")) return;
    leftForPage.current = true;
    leaveLayersByLink();
    setOpenMobile(false);
  };

  if (!me || !viewer) return null;
  const divisionId = viewer.activeDivisionId;
  return (
    <Sidebar
      variant="inset"
      collapsible="icon"
      label={t`Sidebar`}
      data-sidebar-surface=""
      onClick={closeAfterLink}
      mobileFinalFocus={() => {
        if (document.activeElement?.closest("[data-search-dialog]")) return false;
        return leftForPage.current
          ? (document.getElementById(PAGE_HEADING_ID) ?? document.getElementById("main"))
          : true;
      }}
    >
      <SidebarHeader>
        <SidebarTop viewer={viewer} />
        <SearchButton />
      </SidebarHeader>
      <SidebarContent>
        <NavMenu viewer={viewer} />
        {hasWork(viewer) && divisionId ? (
          <Suspense fallback={null}>
            <WorkGroups key={divisionId} scope={{ userId: me.user.id, divisionId }} />
          </Suspense>
        ) : null}
      </SidebarContent>
      <SidebarFooter className="pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]">
        {SidebarTimer ? (
          <Suspense fallback={null}>
            <SidebarTimer />
          </Suspense>
        ) : null}
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col-reverse">
          <Account />
          {hasInbox(viewer) ? <NotificationsBell /> : null}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
