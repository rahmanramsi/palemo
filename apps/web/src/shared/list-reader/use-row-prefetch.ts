import { useRouter } from "@tanstack/react-router";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";

import { rowKeyOf } from "@/shared/list-reader/dom";
import { stepKey, type StepDelta } from "@/shared/list-reader/model";
import { createPrefetchGate, prefetchLimits } from "@/shared/list-reader/prefetch-gate";
import type { RowLink } from "@/shared/list-reader/types";

const restDelayMs = 60;
const neighbourDelayMs = 200;

export function useRowPrefetch({
  keys,
  linkOf,
  selectedKey,
  lastIndex,
  lastDelta,
  onPrefetch,
}: {
  keys: readonly string[];
  linkOf: (key: string) => RowLink | null;
  selectedKey: string | null;
  lastIndex: number;
  lastDelta: RefObject<StepDelta>;
  onPrefetch: ((key: string) => unknown) | undefined;
}) {
  const router = useRouter();
  const [mayPrefetch] = useState(() => createPrefetchGate(prefetchLimits));
  const waiting = useRef<{ key: string; timer: number } | null>(null);

  const prefetch = (key: string) => {
    const link = linkOf(key);
    if (!link || key === selectedKey || !mayPrefetch(key, Date.now())) return;
    if (onPrefetch) void onPrefetch(key);
    else void router.preloadRoute(link as Parameters<typeof router.preloadRoute>[0]);
  };

  const stopWaiting = () => {
    if (waiting.current) window.clearTimeout(waiting.current.timer);
    waiting.current = null;
  };
  useEffect(() => stopWaiting, []);

  const prefetchNeighbour = useEffectEvent(() => {
    const key = stepKey(keys, selectedKey, lastIndex, lastDelta.current);
    if (key) prefetch(key);
  });
  useEffect(() => {
    if (selectedKey === null) return;
    const timer = window.setTimeout(() => prefetchNeighbour(), neighbourDelayMs);
    return () => window.clearTimeout(timer);
  }, [selectedKey]);

  const prefetchAfterRest = (key: string | null) => {
    if (key === waiting.current?.key) return;
    stopWaiting();
    if (key === null) return;
    waiting.current = { key, timer: window.setTimeout(() => prefetch(key), restDelayMs) };
  };

  return {
    onPointerOver: (event: PointerEvent) => {
      if (event.pointerType === "mouse") prefetchAfterRest(rowKeyOf(event.target));
    },
    onPointerLeave: stopWaiting,
    onFocus: (event: { target: EventTarget }) => prefetchAfterRest(rowKeyOf(event.target)),
  };
}
