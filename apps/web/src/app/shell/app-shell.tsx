import { useLingui } from "@lingui/react";
import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { useRealtimeConnection } from "@/app/realtime/use-realtime";
import { installSessionSync } from "@/app/session-sync";
import { InboxAnnouncer } from "@/app/shell/inbox-unread";
import { useRememberVisits } from "@/app/shell/recent-pages/use-remember-visits";
import { RecordSheet } from "@/app/shell/record-sheet";
import { ShellFrame } from "@/app/shell/shell-frame";
import { useRememberSpaces } from "@/app/shell/spaces/use-remember-spaces";
import {
  useAreaLabel,
  useEntityTitle,
  usePageTitle,
  usePublishDisplayedArea,
  useTitleOverride,
} from "@/app/shell/use-page-title";

export function AppShell() {
  const queryClient = useQueryClient();
  const router = useRouter();
  useEffect(() => installSessionSync(queryClient, router), [queryClient, router]);
  useRealtimeConnection();
  usePublishDisplayedArea();
  useRememberVisits();
  useRememberSpaces();
  return (
    <>
      <ShellFrame>
        <Outlet />
        <RecordSheet />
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
