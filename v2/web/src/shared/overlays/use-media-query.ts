import { useSyncExternalStore } from "react";

/**
 * Subscribes to a CSS media query with a synchronous initial value (no first-render flip, so no
 * layout shift). Prefer pure CSS (`md:` variants); use this only when different components must
 * render (e.g. Dialog vs Drawer, which cannot both hold the same form state).
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Tailwind `md` (48rem = 768px, UX §4.1). */
export const MD_QUERY = "(min-width: 48rem)";

/** Phone layout (below Tailwind `md`): Drawer instead of Popover/Dialog (UX §8.6 F-14). */
export function useIsMobile(): boolean {
  return !useMediaQuery(MD_QUERY);
}
