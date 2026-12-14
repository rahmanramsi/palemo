// A dialog whose form renders after it opened (an edit form waiting for its record) gets focus on
// the popup itself. Calling `useOverlayFormReady()` in that form moves focus to its first field once
// it is there, under the same rule as an immediate form (ResponsiveDialog: not after a touch open,
// and only while focus is still on the popup, so nothing the user focused is taken away).
import { createContext, use, useEffect } from "react";

export const OverlayFormReadyContext = createContext<(() => void) | null>(null);

export function useOverlayFormReady() {
  const ready = use(OverlayFormReadyContext);
  useEffect(() => {
    ready?.();
  }, [ready]);
}
