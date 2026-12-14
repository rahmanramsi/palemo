// Menu of one open page (lazy chunk): pin, move left/right (the non-drag way to reorder, SC
// 2.5.7), close, close others, copy link. Short labels only; no "close all".
import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { useRef } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  EllipsisIcon,
  LinkIcon,
  PinIcon,
  PinOffIcon,
  XIcon,
} from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast-manager";

import { canClose, closeOthers, closeTab } from "./actions";
import type { Tab } from "./model";
import { moveRange, moveTab, setPinned, useTabsState } from "./store";

/**
 * Pin/unpin moves the tab across the strip; React re-inserts its node, which drops focus to <body>
 * once the menu has closed. Put it back on that tab's link (WCAG 2.4.3); its menu button is hidden
 * until the tab has focus or hover, so it can't take focus first. Bounded: ~0.5 s.
 */
function keepFocus(id: string, frames = 30) {
  requestAnimationFrame(() => {
    const target = document.querySelector<HTMLElement>(
      `[data-tab-id="${CSS.escape(id)}"] [data-tab-link]`,
    );
    if (target && document.activeElement === document.body) target.focus();
    else if (frames > 0) keepFocus(id, frames - 1);
  });
}

export default function TabMenu({
  tab,
  label,
  className,
  focusFirstItem,
}: {
  tab: Tab;
  label: string;
  className: string;
  /** Opened from the keyboard: the first item gets focus, as when the menu opens by keyboard. */
  focusFirstItem: boolean;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const firstOpen = useRef(focusFirstItem);
  const { t } = useLingui();
  const router = useRouter();
  const state = useTabsState();
  const index = state.tabs.findIndex((item) => item.id === tab.id);
  const [min, max] = moveRange(tab.id, state.tabs);
  const rtl = document.dir === "rtl";
  const others = state.tabs.some((item) => item.id !== tab.id && !item.pinned);
  const copy = () => {
    const url = new URL(tab.href, window.location.href).href;
    navigator.clipboard.writeText(url).then(
      () => toast.add({ type: "success", title: t`Link copied` }),
      () => toast.add({ type: "error", title: t`Link not copied` }),
    );
  };
  return (
    // Opened at once: this chunk loads on the first click of the placeholder button.
    <DropdownMenu
      defaultOpen
      onOpenChangeComplete={(open) => {
        // Mounted open, so the trigger's keyboard path didn't run: focus the first enabled item.
        if (!open || !firstOpen.current) return;
        firstOpen.current = false;
        popup.current
          ?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
          ?.focus();
      }}
    >
      <DropdownMenuTrigger data-tab-menu aria-label={t`Options for ${label}`} className={className}>
        <EllipsisIcon aria-hidden="true" className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent ref={popup} align="start" className="w-52">
        <DropdownMenuItem
          onClick={() => {
            setPinned(tab.id, !tab.pinned);
            keepFocus(tab.id);
          }}
        >
          {tab.pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
          {tab.pinned ? t`Unpin` : t`Pin`}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index <= min} onClick={() => moveTab(tab.id, index - 1)}>
          {rtl ? <ArrowRightIcon aria-hidden="true" /> : <ArrowLeftIcon aria-hidden="true" />}
          {t`Move left`}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index >= max} onClick={() => moveTab(tab.id, index + 1)}>
          {rtl ? <ArrowLeftIcon aria-hidden="true" /> : <ArrowRightIcon aria-hidden="true" />}
          {t`Move right`}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={copy}>
          <LinkIcon aria-hidden="true" />
          {t`Copy link`}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!canClose(state, tab)} onClick={() => closeTab(router, tab.id)}>
          <XIcon aria-hidden="true" />
          {t`Close`}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!others} onClick={() => closeOthers(router, tab.id)}>
          {t`Close others`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
