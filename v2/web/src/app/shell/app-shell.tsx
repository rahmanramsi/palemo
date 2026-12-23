import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useRouter } from "@tanstack/react-router";
import { Suspense, useEffect } from "react";

import { useRealtimeConnection } from "@/app/realtime/use-realtime";
import { installSessionSync } from "@/app/session-sync";
import { InboxAnnouncer } from "@/app/shell/inbox-unread";
import { railTileFallback } from "@/app/shell/rail-tile";
import { RailAccountMenu } from "@/app/shell/lazy-menus";
import { useRememberVisits } from "@/app/shell/recent-pages/use-remember-visits";
import { ShellFrame } from "@/app/shell/shell-frame";
import {
  useAreaLabel,
  useEntityTitle,
  usePageTitle,
  usePublishDisplayedArea,
  useTitleOverride,
} from "@/app/shell/use-page-title";
import { WorkPanel } from "@/app/shell/work-panel";
import { SidebarTimer } from "@/features/time-tracking/shell";
import { lazyWithRetry } from "@/shared/lib/lazy";

const ActiveDivisionPicker = lazyWithRetry(() => import("@/app/shell/active-division-picker"));
const ActiveDivisionTile = lazyWithRetry(() => import("@/app/shell/rail-division-tile"));

export function AppShell() {
  const queryClient = useQueryClient();
  const router = useRouter();
  useEffect(() => installSessionSync(queryClient, router), [queryClient, router]);
  useRealtimeConnection();
  usePublishDisplayedArea();
  useRememberVisits();
  return (
    <>
      <ShellFrame
        divisionPicker={
          <Suspense fallback={railTileFallback}>
            <ActiveDivisionPicker />
          </Suspense>
        }
        divisionTile={
          <Suspense fallback={railTileFallback}>
            <ActiveDivisionTile />
          </Suspense>
        }
        timer={
          SidebarTimer ? (
            <Suspense fallback={null}>
              <SidebarTimer />
            </Suspense>
          ) : null
        }
        account={<RailAccountMenu />}
        workPanel={<WorkPanel />}
      >
        <Outlet />
      </ShellFrame>
      <InboxAnnouncer />
    </>
  );
}

export function useDocumentTitle() {
  const { i18n } = useLingui();
  const title = usePageTitle();
  const override = useTitleOverride();
  const entity = useEntityTitle();
  const area = useAreaLabel();
  const page = title ? i18n._(title) : null;
  const areaText = area ? i18n._(area) : null;
  const routeText = page && areaText && areaText !== page ? `${page} – ${areaText}` : page;
  const text = override ? i18n._(override) : (entity ?? routeText);
  useEffect(() => {
    document.title = text ? `${text} – Palemo` : "Palemo";
  }, [text]);
}
