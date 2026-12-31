import { useRouter, type AnyRouter, type RouterHistory } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";

declare module "@tanstack/react-router" {
  interface HistoryState {
    palemoLayer?: number;
  }
}

interface Layer {
  close: () => void;
}

const layers: Layer[] = [];
const depthOfEntry = new Map<string, number>();
const watched = new WeakSet<AnyRouter>();
let entries = 0;
let scheduled = false;
let leavingByLink = false;

const entryKey = (router: AnyRouter) => router.history.location.state.__TSR_key ?? "";
const depthOf = (router: AnyRouter) => depthOfEntry.get(entryKey(router)) ?? 0;

function addEntry(router: AnyRouter, depth: number): void {
  entries += 1;
  const { latestLocation } = router;
  void router.commitLocation({
    ...latestLocation,
    state: { ...latestLocation.state, palemoLayer: entries },
    resetScroll: false,
    ignoreBlocker: true,
  });
  depthOfEntry.set(entryKey(router), depth);
}

function matchHistory(router: AnyRouter): void {
  scheduled = false;
  const byLink = leavingByLink;
  leavingByLink = false;
  const depth = depthOf(router);
  for (let next = depth + 1; next <= layers.length; next += 1) addEntry(router, next);
  if (depth > layers.length && !byLink) {
    router.history.go(layers.length - depth, { ignoreBlocker: true });
  }
}

function scheduleMatch(router: AnyRouter): void {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => matchHistory(router));
}

function watch(router: AnyRouter): void {
  if (watched.has(router)) return;
  watched.add(router);
  const history: RouterHistory = router.history;
  history.subscribe(({ action }) => {
    if (action.type === "PUSH" || action.type === "REPLACE") return;
    const depth = depthOf(router);
    while (layers.length > depth) layers.pop()?.close();
    if (depth > layers.length && action.type === "BACK") {
      router.history.back({ ignoreBlocker: true });
    }
  });
}

export async function navigateWithinLayers(router: AnyRouter, options: object): Promise<void> {
  await router.navigate({ ...options, replace: layers.length > 0 } as never);
  if (layers.length > 0) scheduleMatch(router);
}

export function leaveLayersByLink(): void {
  leavingByLink = layers.length > 0;
}

export function useBackCloses(open: boolean, onClose: () => void): void {
  const router = useRouter();
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!open) return;
    watch(router);
    const layer: Layer = { close: () => close() };
    layers.push(layer);
    scheduleMatch(router);
    return () => {
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
      scheduleMatch(router);
    };
  }, [open, router]);
}
