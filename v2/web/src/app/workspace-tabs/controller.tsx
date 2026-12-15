import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef } from "react";

import { withoutInferredOrigin } from "@/app/navigation-origin";
import { usePreferences } from "@/app/preferences";
import { useSession } from "@/app/session";
import { onSessionReset } from "@/app/session-cache";
import { toast } from "@/components/ui/toast-manager";
import { MD_QUERY } from "@/shared/overlays/use-media-query";
import { takeFormDone } from "@/shared/overlays/use-overlay-param";

import { takePendingClose } from "./actions";
import { dismissEvictionNotice, showEvictionNotice } from "./eviction-notice";
import {
  isFormRoute,
  isTabRoute,
  setDefaultDivisionOfUser,
  TAB_LIMIT,
  type TabSearch,
} from "./model";
import { startSync, stopSync } from "./persist";
import {
  clearActive,
  getTabsState,
  markPendingActivate,
  removeTabs,
  resetTabs,
  undoEviction,
  visit,
  type Eviction,
} from "./store";
import { resetServerTitles, useTabLabels } from "./titles";

type Router = ReturnType<typeof useRouter>;

let owner: string | null = null;
function purge() {
  stopSync();
  resetTabs();
  scrollPositionByTab.clear();
  resetServerTitles();
  owner = null;
}
onSessionReset(purge);

const scrollPositionByTab = new Map<string, number>();

function buildHref(router: Router) {
  return (routeId: string, params: Record<string, string>, search: TabSearch) => {
    const route = router.routesById[routeId as keyof typeof router.routesById];
    if (!route) return null;
    try {
      return withoutInferredOrigin(
        () => router.buildLocation({ to: route.fullPath, params, search } as never).href,
      );
    } catch {
      return null;
    }
  };
}

export default function WorkspaceTabsController() {
  const router = useRouter();
  const { me } = useSession();
  const { i18n } = useLingui();
  const activeId = getTabsState().activeId;
  const labelOf = useTabLabels(activeId);
  const { workspaceTabs } = usePreferences();
  const live = useRef({ labelOf, i18n, workspaceTabs });
  useLayoutEffect(() => {
    live.current = { labelOf, i18n, workspaceTabs };
  });

  const ownerFromMeNotClient = me ? `${me.tenant.id}:${me.user.id}` : null;
  const defaultDivisionId = me?.default_division_id;
  useLayoutEffect(() => {
    setDefaultDivisionOfUser(defaultDivisionId);
  }, [defaultDivisionId]);
  useLayoutEffect(() => {
    if (owner !== ownerFromMeNotClient && owner !== null) purge();
    if (!ownerFromMeNotClient) return;
    owner = ownerFromMeNotClient;
    startSync(buildHref(router));
  }, [ownerFromMeNotClient, router]);

  useEffect(() => {
    let lastPath: string | null = null;
    const onEviction = (eviction: Eviction) => {
      if (!live.current.workspaceTabs || !window.matchMedia(MD_QUERY).matches) {
        dismissEvictionNotice();
        return;
      }
      const label = live.current.labelOf(eviction.closed);
      let done = false;
      showEvictionNotice(live.current.i18n, label, () => {
        if (done) return;
        done = true;
        const { show } = undoEviction(eviction);
        if (show) {
          markPendingActivate(show.id);
          void withoutInferredOrigin(() => router.navigate({ href: show.href }));
        }
      });
    };
    const handle = () => {
      const { location, matches } = router.state;
      const leaf = matches.at(-1);
      const pathChanged = lastPath !== location.pathname;
      lastPath = location.pathname;
      const closing = takePendingClose(location.href);
      if (!leaf || !isTabRoute(leaf.routeId)) {
        clearActive();
      } else {
        const params: Record<string, string> = {};
        for (const [name, value] of Object.entries(leaf.params as Record<string, unknown>)) {
          if (typeof value === "string" && name !== "_splat") params[name] = value;
        }
        const before = getTabsState().tabs.find((tab) => tab.id === getTabsState().activeId);
        const formDone = pathChanged && takeFormDone();
        const result = visit({
          routeId: leaf.routeId,
          params,
          search: (leaf.search ?? {}) as TabSearch,
          href: location.href,
          entryKey: location.state.__TSR_key ?? location.state.key,
          pathChanged,
          pinsHold: live.current.workspaceTabs,
        });
        if (result.kind === "refused") {
          const limit = TAB_LIMIT;
          toast.add({ type: "warning", title: live.current.i18n._(msg`${limit}-tab limit`) });
          const previous = result.previous;
          if (previous) {
            markPendingActivate(previous.id);
            void withoutInferredOrigin(() =>
              router.navigate({ href: previous.href, replace: true }),
            );
          } else {
            clearActive();
          }
        } else {
          if (result.eviction) onEviction(result.eviction);
          if (formDone && before && before.id !== result.tabId && isFormRoute(before.routeId)) {
            removeTabs([before.id]);
            scrollPositionByTab.delete(before.id);
          }
          if (result.chosen) {
            const y = scrollPositionByTab.get(result.tabId);
            if (y) requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
          }
        }
      }
      if (closing) {
        removeTabs([closing]);
        scrollPositionByTab.delete(closing);
      }
    };
    handle();
    const offResolved = router.subscribe("onResolved", handle);
    const offBefore = router.subscribe("onBeforeNavigate", () => {
      const active = getTabsState().activeId;
      if (active) scrollPositionByTab.set(active, window.scrollY);
    });
    return () => {
      offResolved();
      offBefore();
    };
  }, [router]);

  return null;
}
