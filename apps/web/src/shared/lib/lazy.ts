import { createElement, lazy, type ComponentProps, type ComponentType } from "react";

type ComponentWithContravariantProps = ComponentType<any>;
type LazyModule = { default: ComponentWithContravariantProps };

export type LazyWithRetry<M extends LazyModule> = ComponentType<ComponentProps<M["default"]>> & {
  preload: () => Promise<M | undefined>;
};

const RELOAD_MARK_PREFIX = "lazy_retry_reload:";
const entryChunkUrlAsAppVersion = import.meta.url;
const CURRENT_APP_VERSION_MARK = RELOAD_MARK_PREFIX + entryChunkUrlAsAppVersion;
const ROUTER_RELOAD_MARK_PREFIX = "tanstack_router_reload:";
const LEAVING_ENDS_MS = 10_000;
const resettersOfFailedImports = new Set<() => void>();

export function resetFailedLazyImports(): void {
  resettersOfFailedImports.forEach((reset) => reset());
  resettersOfFailedImports.clear();
}

let leaving: { ended: Promise<void>; end: () => void } | null = null;

function noteLeavingPage(): void {
  leaving?.end();
  let end = () => {};
  const ended = new Promise<void>((resolve) => {
    const timer = setTimeout(() => end(), LEAVING_ENDS_MS);
    end = () => {
      clearTimeout(timer);
      leaving = null;
      resolve();
    };
  });
  leaving = { ended, end };
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", noteLeavingPage);
  window.addEventListener("pageshow", () => leaving?.end());
}

let pageChunkFailed = false;

export function notePageChunkFailure(message: string): void {
  pageChunkFailed = true;
  if (navigator.onLine && !leaving) return;
  try {
    sessionStorage.setItem(ROUTER_RELOAD_MARK_PREFIX + message, "1");
  } catch {}
}

export function clearRouterReloadMarksUnlessChunkFailed(): void {
  if (pageChunkFailed) return;
  try {
    for (const k of Object.keys(sessionStorage)) {
      if (k.startsWith(ROUTER_RELOAD_MARK_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {}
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
      if (leaving && isMissingChunkError(error)) {
        return leaving.ended.then(loadReloadingOnceWhenDeployRemovedChunk);
      }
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
