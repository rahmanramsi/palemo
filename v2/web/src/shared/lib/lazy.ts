import { createElement, lazy, type ComponentProps, type ComponentType } from "react";

type ComponentWithContravariantProps = ComponentType<any>;
type LazyModule = { default: ComponentWithContravariantProps };

export type LazyWithRetry<M extends LazyModule> = ComponentType<ComponentProps<M["default"]>> & {
  preload: () => Promise<M | undefined>;
};

const RELOAD_MARK_PREFIX = "lazy_retry_reload:";
const entryChunkUrlAsAppVersion = import.meta.url;
const CURRENT_APP_VERSION_MARK = RELOAD_MARK_PREFIX + entryChunkUrlAsAppVersion;
const resettersOfFailedImports = new Set<() => void>();

export function resetFailedLazyImports(): void {
  resettersOfFailedImports.forEach((reset) => reset());
  resettersOfFailedImports.clear();
}

function isMissingChunkError(error: unknown): boolean {
  return /module|preload CSS/.test(String(error));
}

function staySuspendedUntilReload<M>(): Promise<M> {
  return new Promise<M>(() => {});
}

export function lazyWithRetry<M extends LazyModule>(
  factory: () => Promise<M>,
  key = String(factory),
): LazyWithRetry<M> {
  const reloadMarkOfThisChunk = CURRENT_APP_VERSION_MARK + key;
  const loadAndClearStaleReloadMarks = () =>
    factory().then((module) => {
      try {
        for (const k of Object.keys(sessionStorage)) {
          if (
            k.startsWith(RELOAD_MARK_PREFIX) &&
            (k === reloadMarkOfThisChunk || !k.startsWith(CURRENT_APP_VERSION_MARK))
          ) {
            sessionStorage.removeItem(k);
          }
        }
      } catch {}
      return module;
    });
  const loadReloadingOnceWhenDeployRemovedChunk = (): Promise<M> =>
    loadAndClearStaleReloadMarks().catch((error: unknown) => {
      try {
        if (
          isMissingChunkError(error) &&
          navigator.onLine &&
          !sessionStorage.getItem(reloadMarkOfThisChunk)
        ) {
          sessionStorage.setItem(reloadMarkOfThisChunk, "1");
          location.reload();
          return staySuspendedUntilReload<M>();
        }
      } catch {}
      resettersOfFailedImports.add(() => (Lazy = lazy(loadReloadingOnceWhenDeployRemovedChunk)));
      throw error;
    });
  let Lazy = lazy(loadReloadingOnceWhenDeployRemovedChunk);

  const LazyWithRetry = (props: ComponentProps<M["default"]>) => createElement(Lazy, props);
  LazyWithRetry.preload = () => loadAndClearStaleReloadMarks().catch(() => undefined);
  return LazyWithRetry;
}
