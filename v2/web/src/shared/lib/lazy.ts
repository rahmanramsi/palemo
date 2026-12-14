// The one way to lazy-load a component (React.lazy is banned elsewhere by ESLint). A deploy
// replaces the hashed chunks, so a tab still running the old index gets a 404 for a dialog or
// section chunk ("Importing a module script failed"). TanStack Router reloads only for route
// chunks (src/app/router.ts); this covers component chunks the same way:
// - Online and not yet tried for this chunk in this app version: mark the try in sessionStorage
//   and reload once (the new index has the new chunk names). The reload happens only when the
//   component renders (the user opens the dialog/section), never from `preload()`.
// - Offline, or the reload already happened: throw, so the nearest error UI shows (route
//   DefaultRouteError). React keeps the rejected lazy (re-creating it on rejection made React
//   re-import in a tight loop), so it is one request per open; "Try again" (ErrorFallback) calls
//   resetFailedLazyImports() first, which gives each failed component a fresh import.
// - A successful import clears the mark, and the marks of older app versions (left behind by the
//   reload), so a later deploy can reload again and the marks don't pile up.
// Kept tiny: it lives in the entry chunk (size budget).
import { createElement, lazy, type ComponentProps, type ComponentType } from "react";

// `any`: component props are contravariant, so ComponentType<unknown> would reject most components.
type LazyModule = { default: ComponentType<any> };

export type LazyWithRetry<M extends LazyModule> = ComponentType<ComponentProps<M["default"]>> & {
  /** Warm the chunk (hover/focus/idle). Never reloads; resolves to undefined on failure. */
  preload: () => Promise<M | undefined>;
};

const PREFIX = "lazy_retry_reload:";
// This module is in the entry chunk, whose hashed URL changes with every deploy that renames a
// chunk: it is the app version (constant in dev).
const VERSION = PREFIX + import.meta.url;
// Resetters of the components whose import failed (rejected lazy kept until an explicit retry).
const failed = new Set<() => void>();

/** Error UI "Try again": the next render of every failed lazy component imports again. */
export function resetFailedLazyImports(): void {
  failed.forEach((reset) => reset());
  failed.clear();
}

/**
 * React.lazy with a one-time reload when a deploy removed the chunk. Call at module top level.
 * `key` names the chunk in the reload guard; it defaults to the factory source (in a build it
 * holds the hashed chunk path).
 */
export function lazyWithRetry<M extends LazyModule>(
  factory: () => Promise<M>,
  key = String(factory),
): LazyWithRetry<M> {
  const guard = VERSION + key;
  const load = () =>
    factory().then((module) => {
      try {
        // This chunk's mark, and the marks of older app versions (left behind by the reload).
        for (const k of Object.keys(sessionStorage)) {
          if (k.startsWith(PREFIX) && (k === guard || !k.startsWith(VERSION))) {
            sessionStorage.removeItem(k);
          }
        }
      } catch {
        // Storage unavailable: there is no guard to clear.
      }
      return module;
    });
  const loadForRender = (): Promise<M> =>
    load().catch((error: unknown) => {
      // Missing chunk (Chrome/Firefox "…dynamically imported module", Safari "Importing a module
      // script failed", Vite "Unable to preload CSS").
      try {
        if (
          /module|preload CSS/.test(String(error)) &&
          navigator.onLine &&
          !sessionStorage.getItem(guard)
        ) {
          sessionStorage.setItem(guard, "1");
          location.reload();
          return new Promise<M>(() => {}); // Keep the Suspense fallback until the page reloads.
        }
      } catch {
        // Storage unavailable: no guard, so no reload (it could loop); show the error UI.
      }
      // Keep this rejected lazy (the boundary gets the error); "Try again" swaps in a fresh one.
      failed.add(() => (Lazy = lazy(loadForRender)));
      throw error;
    });
  let Lazy = lazy(loadForRender);

  const LazyWithRetry = (props: ComponentProps<M["default"]>) => createElement(Lazy, props);
  LazyWithRetry.preload = () => load().catch(() => undefined);
  return LazyWithRetry;
}
