import { createContext, use, useEffect } from "react";

export const OverlayFormReadyContext = createContext<(() => void) | null>(null);

export function useOverlayFormReady() {
  const ready = use(OverlayFormReadyContext);
  useEffect(() => {
    ready?.();
  }, [ready]);
}
