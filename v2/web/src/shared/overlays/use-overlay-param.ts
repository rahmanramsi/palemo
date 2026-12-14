// URL-driven overlay state (UX §8.2): a create/edit dialog, drawer or sheet is open while a search
// param is present (`?new=user`, `?edit=<id>`). Android Back then closes it instead of leaving the
// route, deep links work, and refresh keeps the context. Confirmations (AlertDialog) are NOT in the
// URL. This module is tiny and has no UI imports, so it may be used from eagerly loaded code.
import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useState } from "react";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Set on the history entry pushed by useOverlayParam().open; tells close() to go back. */
    palemoOverlay?: string;
  }
}

type SearchRecord = Record<string, unknown>;

// One-shot bypass of the "Discard changes?" guard for the next navigation (after a successful save).
// Time-boxed so a forced close that needed no guard cannot leak into a later navigation.
let bypassGuardUntil = 0;

/**
 * Skip the "Discard changes?" guard for the next navigation only (within 1 s). For route forms that
 * navigate away right after a successful save, before the cleared dirty state has re-rendered.
 */
export function skipNextDiscardGuard(): void {
  bypassGuardUntil = Date.now() + 1000;
  formDoneUntil = Date.now() + 5000;
}

// A route form saved and is leaving (set with the bypass above). Read once by the open-pages tabs:
// the form's tab is replaced by the page it goes to (a saved form is done).
let formDoneUntil = 0;

/** True (once) when a route form just saved and navigated away. */
export function takeFormDone(): boolean {
  const value = Date.now() < formDoneUntil;
  formDoneUntil = 0;
  return value;
}

/** Used by the discard guard: true (once) when the next close must not ask for confirmation. */
export function consumeDiscardGuardBypass(): boolean {
  const value = Date.now() < bypassGuardUntil;
  bypassGuardUntil = 0;
  return value;
}

export type OverlayParam = {
  /** Current value of the param (e.g. "user" or an id), undefined when closed. */
  value: string | undefined;
  isOpen: boolean;
  /** Opens the overlay by pushing a history entry with `param=value`. */
  open: (value?: string) => void;
  /**
   * Closes the overlay. Goes back in history when the overlay pushed the entry (so Back/Forward
   * stay symmetric), otherwise replaces the URL without the param. `{ force: true }` skips the
   * "Discard changes?" guard (use it after a successful save).
   */
  close: (options?: { force?: boolean }) => void;
};

/** Reads/writes one overlay search param on the current route. The route's search schema must accept it. */
export function useOverlayParam(param: string): OverlayParam {
  const search = useSearch({ strict: false }) as SearchRecord;
  const navigate = useNavigate();
  const router = useRouter();
  const raw = search[param];
  const value =
    typeof raw === "string" ? raw : raw === undefined || raw === null ? undefined : String(raw);

  return {
    value,
    isOpen: value !== undefined,
    open: (next = "1") => {
      const update = (prev: SearchRecord) => ({ ...prev, [param]: next });
      void navigate({
        to: ".",
        search: update as never,
        state: (prev) => ({ ...prev, palemoOverlay: param }),
        resetScroll: false,
      });
    },
    close: (options) => {
      if (options?.force) bypassGuardUntil = Date.now() + 1000;
      if (router.state.location.state.palemoOverlay === param && window.history.length > 1) {
        router.history.back();
        return;
      }
      const update = (prev: SearchRecord) => ({ ...prev, [param]: undefined });
      void navigate({ to: ".", search: update as never, replace: true, resetScroll: false });
    },
  };
}

/**
 * Keeps a lazily loaded overlay mounted after its first open (so its chunk loads on demand and the
 * closing animation can run). Typical use:
 *
 *   const CreateUserDialog = lazyWithRetry(() => import("@/features/users/components/create-user-dialog"));
 *   const overlay = useOverlayParam("new");
 *   const mounted = useMountAfterFirstOpen(overlay.value === "user");
 *   {mounted ? <Suspense fallback={null}><CreateUserDialog open={overlay.value === "user"} onClose={overlay.close} /></Suspense> : null}
 */
export function useMountAfterFirstOpen(open: boolean): boolean {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  return mounted || open;
}
