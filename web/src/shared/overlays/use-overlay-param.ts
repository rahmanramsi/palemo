import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { useState } from "react";

declare module "@tanstack/react-router" {
  interface HistoryState {
    palemoOverlay?: string;
  }
}

type SearchRecord = Record<string, unknown>;

const discardGuardBypassWindowMs = 1000;
const formDoneWindowMs = 5000;
let bypassGuardUntil = 0;

export function skipNextDiscardGuard(): void {
  bypassGuardUntil = Date.now() + discardGuardBypassWindowMs;
  formDoneUntil = Date.now() + formDoneWindowMs;
}

let formDoneUntil = 0;

export function takeFormDone(): boolean {
  const value = Date.now() < formDoneUntil;
  formDoneUntil = 0;
  return value;
}

export function consumeDiscardGuardBypass(): boolean {
  const value = Date.now() < bypassGuardUntil;
  bypassGuardUntil = 0;
  return value;
}

export type OverlayParam = {
  value: string | undefined;
  isOpen: boolean;
  open: (value?: string) => void;
  close: (options?: { force?: boolean }) => void;
};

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

export function useMountAfterFirstOpen(open: boolean): boolean {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  return mounted || open;
}
