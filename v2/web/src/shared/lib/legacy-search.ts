// Old URLs (before the IA changes) carried state in search params that the route schema no longer
// accepts. Pages read the raw param here and redirect, so the check stays out of the entry chunk.
import { useLocation } from "@tanstack/react-router";

/** The raw value of `key` in the current URL's search, as text (undefined when absent). */
export function useLegacySearchParam(key: string): string | undefined {
  return useLocation({
    select: (l) => {
      const value = (l.search as Record<string, unknown>)[key];
      return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
    },
  });
}
