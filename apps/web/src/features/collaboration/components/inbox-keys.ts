import { useEffect, useEffectEvent, type RefObject } from "react";

import { keyAreaOf } from "@/shared/list-reader/dom";
import { keyCommand } from "@/shared/list-reader/model";

const rowLinks = "[data-slot=inbox-row] > :is(a[href], div[tabindex='0'])";

function visibleLinks(area: HTMLElement): HTMLElement[] {
  return [...area.querySelectorAll<HTMLElement>(rowLinks)];
}

export function useInboxKeys(areaRef: RefObject<HTMLElement | null>, open: boolean) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const root = areaRef.current?.querySelector<HTMLElement>("[data-list-reader]");
    if (!root || event.defaultPrevented || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (root.querySelector("section[inert]")) return;
    const area = keyAreaOf(event.target, root);
    if (area === null || (area === "reader" && open)) return;
    const command = keyCommand({ key: event.key, area, single: false, open });
    if (command !== "next" && command !== "previous") return;
    event.preventDefault();
    const links = visibleLinks(root);
    const row = (event.target as Element).closest("[data-slot=inbox-row]");
    const from = links.findIndex((link) => row?.contains(link));
    const to =
      from === -1
        ? command === "next"
          ? 0
          : links.length - 1
        : command === "next"
          ? from + 1
          : from - 1;
    const next = links[to];
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: "nearest" });
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listener, true);
    return () => document.removeEventListener("keydown", listener, true);
  }, []);
}
