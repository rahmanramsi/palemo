// Follows the router (WT-2): every resolved page inside the shell activates its tab or opens one.
// Mounted by the shell at every width (the phone list in "More" shows the same tabs); renders
// nothing. Owns the sync with the API for the signed-in user and its purge (sign-out, user switch).
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef } from "react";

import { useSession } from "@/app/session";
import { onSessionReset } from "@/app/session-cache";
import { toast } from "@/components/ui/toast-manager";
import { MD_QUERY } from "@/shared/overlays/use-media-query";
import { takeFormDone } from "@/shared/overlays/use-overlay-param";

import { takePendingClose } from "./actions";
import { isFormRoute, isTabRoute, TAB_LIMIT, type TabSearch } from "./model";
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
  scrolls.clear();
  resetServerTitles();
  owner = null;
}
onSessionReset(purge);

/** Scroll position per tab, so returning to a tab shows the page where it was left (WT-8). */
const scrolls = new Map<string, number>();

function buildHref(router: Router) {
  return (routeId: string, params: Record<string, string>, search: TabSearch) => {
    const route = router.routesById[routeId as keyof typeof router.routesById];
    if (!route) return null;
    try {
      return router.buildLocation({ to: route.fullPath, params, search } as never).href;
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
  // Latest label/translation functions for the router callbacks (no resubscription per render).
  const live = useRef({ labelOf, i18n });
  useLayoutEffect(() => {
    live.current = { labelOf, i18n };
  });

  // Signed-in user (tenant + user from /me, never from the client): another user → purge first.
  const user = me ? `${me.tenant.id}:${me.user.id}` : null;
  useLayoutEffect(() => {
    // Before paint, so a list of the previous user is never shown (sign-out purges it already).
    if (owner !== user && owner !== null) purge();
    if (!user) return; // dev role preview without an API: tabs stay in memory only
    owner = user;
    startSync(buildHref(router));
  }, [user, router]);

  useEffect(() => {
    let lastPath: string | null = null;
    // One eviction toast at a time: a newer one replaces it (its Undo would be stale anyway).
    let evictionToast: string | null = null;
    const onEviction = (eviction: Eviction) => {
      // An older eviction's Undo is stale now.
      if (evictionToast) toast.close(evictionToast);
      evictionToast = null;
      // Phones (below md): no toast (coordinator decision (b), thr_esyjdasp22). The tabs are only
      // in the More sheet there, and the toast would cover the page title; the eviction is the same.
      if (!window.matchMedia(MD_QUERY).matches) return;
      const { labelOf, i18n } = live.current;
      const label = labelOf(eviction.closed);
      let done = false;
      const id = toast.add({
        title: i18n._(msg`${label} closed`),
        // An action in a toast stays long enough to reach it (UX §6, WCAG 2.2.1).
        timeout: 10_000,
        actionProps: {
          children: i18n._(msg`Undo`),
          onClick: () => {
            if (done) return;
            done = true;
            toast.close(id);
            if (evictionToast === id) evictionToast = null;
            const { show } = undoEviction(eviction);
            if (show) {
              markPendingActivate(show.id);
              void router.navigate({ href: show.href });
            }
          },
        },
      });
      evictionToast = id;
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
        });
        if (result.kind === "refused") {
          // WT-5: every tab is pinned; the page doesn't open, the previous one stays.
          const limit = TAB_LIMIT;
          toast.add({ type: "warning", title: live.current.i18n._(msg`${limit}-tab limit`) });
          if (result.previous) {
            markPendingActivate(result.previous.id);
            void router.navigate({ href: result.previous.href, replace: true });
          } else {
            clearActive();
          }
        } else {
          if (result.eviction) onEviction(result.eviction);
          // A saved form (new/edit page) is done: its tab gives way to the page it opened.
          if (formDone && before && before.id !== result.tabId && isFormRoute(before.routeId)) {
            removeTabs([before.id]);
            scrolls.delete(before.id);
          }
          if (result.chosen) {
            const y = scrolls.get(result.tabId);
            if (y) requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
          }
        }
      }
      if (closing) {
        removeTabs([closing]);
        scrolls.delete(closing);
      }
    };
    handle();
    const offResolved = router.subscribe("onResolved", handle);
    const offBefore = router.subscribe("onBeforeNavigate", () => {
      const active = getTabsState().activeId;
      if (active) scrolls.set(active, window.scrollY);
    });
    return () => {
      offResolved();
      offBefore();
    };
  }, [router]);

  return null;
}
