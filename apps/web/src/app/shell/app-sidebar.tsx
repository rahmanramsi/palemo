import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";

import { useSession } from "@/app/session";
import { leaveLayersByLink, useBackCloses } from "@/app/shell/back-layers";
import { ConsolePanel } from "@/app/shell/console-panel";
import { FOLD_BUTTON } from "@/app/shell/fold-button";
import { Rail } from "@/app/shell/rail";
import { useShellState } from "@/app/shell/shell-state";
import { SpacePanel } from "@/app/shell/space-panel";
import { Sidebar, useSidebar } from "@/components/ui/sidebar";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { isPlainClick } from "@/shared/lib/plain-click";

const appSidebarClass = "p-0 data-[side=left]:data-[mobile=true]:w-[min(21rem,calc(100vw-2.5rem))]";

function useKeepFocusWhenFolding(open: boolean, isMobile: boolean): void {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      last.current = event.target instanceof Element ? event.target : null;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, []);
  useLayoutEffect(() => {
    if (isMobile || document.activeElement !== document.body) return;
    if (!last.current || last.current.isConnected) return;
    document.querySelector<HTMLElement>(FOLD_BUTTON)?.focus({ preventScroll: true });
  }, [open, isMobile]);
}

export function AppSidebar() {
  const { t } = useLingui();
  const { me } = useSession();
  const { viewer, space } = useShellState();
  const { open, isMobile, openMobile, setOpenMobile } = useSidebar();
  const router = useRouter();
  const leftForPage = useRef(false);
  const changingSpace = useRef(false);
  useBackCloses(isMobile && openMobile, () => setOpenMobile(false));
  useKeepFocusWhenFolding(open, isMobile);

  useEffect(() => {
    if (!openMobile) return;
    leftForPage.current = false;
    return router.subscribe("onBeforeLoad", (event) => {
      if (!event.pathChanged || changingSpace.current) return;
      leftForPage.current = true;
      setOpenMobile(false);
    });
  }, [openMobile, router, setOpenMobile]);

  const onClickCapture = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    changingSpace.current = target?.closest("[data-rail] nav a[href]") !== null && target !== null;
  };

  const closeAfterLink = (event: MouseEvent) => {
    if (!openMobile || !isPlainClick(event) || !(event.target instanceof Element)) return;
    if (changingSpace.current || !event.target.closest("a[href]")) return;
    leftForPage.current = true;
    leaveLayersByLink();
    setOpenMobile(false);
  };

  if (!me || !viewer) return null;
  const inConsole = space === "console";
  const shown = open || isMobile;
  return (
    <Sidebar
      variant="inset"
      collapsible={inConsole ? "offcanvas" : "icon"}
      label={t`Sidebar`}
      data-sidebar-surface=""
      onClickCapture={onClickCapture}
      onClick={closeAfterLink}
      className={inConsole ? "" : appSidebarClass}
      mobileFinalFocus={() => {
        if (document.activeElement?.closest("[data-search-dialog]")) return false;
        return leftForPage.current
          ? (document.getElementById(PAGE_HEADING_ID) ?? document.getElementById("main"))
          : true;
      }}
    >
      {inConsole ? (
        shown ? (
          <ConsolePanel viewer={viewer} />
        ) : null
      ) : (
        <div className="flex min-h-0 w-full flex-1">
          <Rail viewer={viewer} />
          {shown ? <SpacePanel space={space} viewer={viewer} /> : null}
        </div>
      )}
    </Sidebar>
  );
}
