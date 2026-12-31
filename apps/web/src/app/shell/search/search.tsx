import { useLingui } from "@lingui/react/macro";
import { SearchIcon } from "lucide-react";
import { createContext, Suspense, use, useEffect, useMemo, useState, type ReactNode } from "react";

import { useBackCloses } from "@/app/shell/back-layers";
import { captureTyping, takeTyped } from "@/app/shell/search/early-typing";
import { railButtonClass } from "@/app/shell/rail-button";
import { useShellState } from "@/app/shell/shell-state";
import { Kbd } from "@/components/ui/kbd";
import { useSidebar } from "@/components/ui/sidebar";
import { lazyWithRetry } from "@/shared/lib/lazy";

const SearchDialog = lazyWithRetry(() => import("@/app/shell/search/search-dialog"));

const PRELOAD_DELAY_MS = 2_000;
const OPEN_DIALOGS =
  '[data-slot="dialog-content"]:not([data-search-dialog]), [data-slot="alert-dialog-content"]';

const SearchContext = createContext<{ openSearch: () => void } | null>(null);

function useSearchDialog() {
  const value = use(SearchContext);
  if (!value) throw new Error("useSearchDialog outside SearchProvider");
  return value;
}

function isSearchShortcut(event: KeyboardEvent): boolean {
  return (
    event.key.toLowerCase() === "k" &&
    (event.metaKey || event.ctrlKey) &&
    !event.shiftKey &&
    !event.altKey &&
    !event.defaultPrevented
  );
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const { viewer } = useShellState();
  const { isMobile } = useSidebar();
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  if (open && !used) setUsed(true);
  useBackCloses(open && isMobile, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    return () => void takeTyped();
  }, [open]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event) || document.querySelector(OPEN_DIALOGS)) return;
      event.preventDefault();
      if (event.repeat) return;
      if (!document.querySelector("[data-search-dialog]")) captureTyping(() => setOpen(false));
      setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void SearchDialog.preload(), PRELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  const value = useMemo(
    () => ({
      openSearch: () => {
        captureTyping(() => setOpen(false));
        setOpen(true);
      },
    }),
    [],
  );
  return (
    <SearchContext value={value}>
      {children}
      {used && viewer ? (
        <Suspense fallback={null}>
          <SearchDialog open={open} onOpenChange={setOpen} viewer={viewer} />
        </Suspense>
      ) : null}
    </SearchContext>
  );
}

function shortcutText(): string {
  return /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl+K";
}

export function RailSearchButton() {
  const { t } = useLingui();
  const { openSearch } = useSearchDialog();
  const label = t`Search`;
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-keyshortcuts="Meta+K Control+K"
      data-sidebar-tooltip={label}
      onPointerEnter={() => void SearchDialog.preload()}
      onClick={openSearch}
      className={railButtonClass}
    >
      <SearchIcon aria-hidden="true" className="size-4.5" />
    </button>
  );
}

export function SearchButton() {
  const { t } = useLingui();
  const { openSearch } = useSearchDialog();
  const { isMobile, setOpenMobile } = useSidebar();
  const label = t`Search`;
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-keyshortcuts="Meta+K Control+K"
      onPointerEnter={() => void SearchDialog.preload()}
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        openSearch();
      }}
      className="press flex h-8 w-full items-center gap-2 rounded-md border border-input bg-background/40 px-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring pointer-coarse:h-11"
    >
      <SearchIcon aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-start">{label}</span>
      <Kbd className="pointer-coarse:hidden">{shortcutText()}</Kbd>
    </button>
  );
}
