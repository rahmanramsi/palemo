import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

import { readPreference, writePreference } from "@/app/preferences-storage";

const panelFitsFromPx = 800;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function useStoredOpen(
  storageKey: string,
  openAtFirst: boolean,
): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    subscribe,
    () => {
      const stored = readPreference(storageKey);
      return openAtFirst ? stored !== "collapsed" : stored === "expanded";
    },
    () => openAtFirst,
  );
  return [
    open,
    (next) => {
      writePreference(storageKey, next ? "expanded" : "collapsed");
      listeners.forEach((listener) => listener());
    },
  ];
}

export type SidePanelState = {
  fits: boolean;
  open: boolean;
  shown: boolean;
  toggle: () => void;
};

export function useSidePanel(
  storageKey: string,
  { openAtFirst = true }: { openAtFirst?: boolean } = {},
): [frameRef: RefObject<HTMLDivElement | null>, panel: SidePanelState] {
  const frameRef = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(false);
  const [open, setOpen] = useStoredOpen(storageKey, openAtFirst);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => setFits(frame.getBoundingClientRect().width >= panelFitsFromPx);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  return [frameRef, { fits, open, shown: fits && open, toggle: () => setOpen(!open) }];
}
