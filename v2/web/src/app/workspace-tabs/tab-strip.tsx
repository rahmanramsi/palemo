// "Open pages" strip in the top row beside the timer, lg and up (WT-9, WT-12). A <nav> of links with
// aria-current (not a tablist): each tab is a link to its page, the close and menu buttons are
// separate controls next to it (no nested interactive elements). Reorder by native drag and by
// the menu's Move left/right (WT-10, SC 2.5.7). No global shortcuts (WT-11); inside the strip,
// ←/→/Home/End move between tabs and Delete closes one.
import { useLingui } from "@lingui/react/macro";
import { useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { EllipsisIcon, PinIcon, XIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";

import { canClose, closeTab, openTab } from "./actions";
import { OpenPagesButton } from "./open-pages-button";
import type { Tab } from "./model";
import { moveRange, moveTab, useTabsState } from "./store";
import { useTabLabels } from "./titles";

const TabMenu = lazyWithRetry(() => import("./tab-menu"));

const controlClass =
  "grid size-6 shrink-0 place-items-center rounded-md hover:bg-foreground/10 focus-visible:-outline-offset-2";

const isPlainClick = (event: React.MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function TabStrip() {
  const { t } = useLingui();
  const router = useRouter();
  const state = useTabsState();
  const { tabs, activeId } = state;
  const labelOf = useTabLabels(activeId);
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);

  // Keep the current tab in view when the strip scrolls (many tabs on a narrow lg window), also
  // when the stored tabs arrive after a reload; clear of the faded edges (scroll-px-10).
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

  // More tabs than fit: the clipped edge fades out, a mouse wheel scrolls the strip sideways, and a
  // "+n" button (n = tabs cut off at either edge) opens the list of all open pages (JR5-03).
  const [overflow, setOverflow] = useState({ start: false, end: false, hidden: 0 });
  useEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const update = () => {
      const offset = Math.abs(ul.scrollLeft); // negative in RTL
      const start = offset > 1;
      const end = offset + ul.clientWidth < ul.scrollWidth - 1;
      let hidden = 0;
      if (start || end) {
        const box = ul.getBoundingClientRect();
        for (const li of ul.children) {
          const r = li.getBoundingClientRect();
          if (r.left < box.left - 1 || r.right > box.right + 1) hidden += 1;
        }
      }
      setOverflow((prev) =>
        prev.start === start && prev.end === end && prev.hidden === hidden
          ? prev
          : { start, end, hidden },
      );
    };
    const onWheel = (event: WheelEvent) => {
      if (ul.scrollWidth <= ul.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
        return;
      }
      event.preventDefault();
      ul.scrollLeft += document.dir === "rtl" ? -event.deltaY : event.deltaY;
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(ul);
    // Tab widths change when their titles load (≤ 8 tabs, WT-4).
    for (const li of ul.children) observer.observe(li);
    ul.addEventListener("scroll", update, { passive: true });
    ul.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      ul.removeEventListener("scroll", update);
      ul.removeEventListener("wheel", onWheel);
    };
  }, [tabs.length]);
  const mask =
    overflow.start || overflow.end
      ? `linear-gradient(to ${document.dir === "rtl" ? "left" : "right"}, ${
          overflow.start ? "transparent, #000 2.5rem" : "#000"
        }, ${overflow.end ? "#000 calc(100% - 2.5rem), transparent" : "#000"})`
      : undefined;

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const target = event.target as HTMLElement;
    if (!target.matches("a[data-tab-link]")) return;
    const links = [...(list.current?.querySelectorAll<HTMLElement>("a[data-tab-link]") ?? [])];
    const index = links.indexOf(target);
    const go = (i: number) => {
      event.preventDefault();
      links[(i + links.length) % links.length]?.focus();
    };
    if (event.key === "ArrowRight") go(index + 1);
    else if (event.key === "ArrowLeft") go(index - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(links.length - 1);
    else if (event.key === "Delete") {
      const tab = tabs[index];
      if (!tab || !canClose(state, tab)) return;
      event.preventDefault();
      // Focus stays in the strip: the next tab's link (or the previous one at the end).
      (links[index + 1] ?? links[index - 1])?.focus();
      closeTab(router, tab.id);
    } else if ((event.key === "F10" && event.shiftKey) || event.key === "ContextMenu") {
      event.preventDefault();
      target.parentElement?.querySelector<HTMLElement>("[data-tab-menu]")?.click();
    }
  };

  const dropIndex = (event: DragEvent<HTMLLIElement>, index: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    const after = event.clientX > box.left + box.width / 2;
    return document.dir === "rtl" ? (after ? index : index + 1) : after ? index + 1 : index;
  };

  return (
    <nav aria-label={t`Open pages`} className="flex h-full items-center gap-1">
      <ul
        ref={list}
        onKeyDown={onKeyDown}
        style={mask ? { maskImage: mask } : undefined}
        className="flex h-full min-w-0 flex-1 scroll-px-10 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
      >
        {tabs.map((tab, index) => {
          const label = labelOf(tab);
          const active = tab.id === activeId;
          const [min, max] = moveRange(tab.id, tabs);
          const showDrop =
            drag && drag.id !== tab.id && drag.over === index && index >= min && index <= max + 1;
          return (
            <li
              key={tab.id}
              data-tab-id={tab.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/uri-list", new URL(tab.href, location.href).href);
                setDrag({ id: tab.id, over: index });
              }}
              onDragOver={(event) => {
                if (!drag) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const over = dropIndex(event, index);
                if (over !== drag.over) setDrag({ ...drag, over });
              }}
              onDrop={(event) => {
                if (!drag) return;
                event.preventDefault();
                const from = tabs.findIndex((t) => t.id === drag.id);
                const to = dropIndex(event, index);
                moveTab(drag.id, to > from ? to - 1 : to);
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              className={cn(
                "group relative flex h-9 max-w-52 min-w-32 flex-[1_1_10rem] items-center rounded-lg text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
                active &&
                  "max-w-64 min-w-40 flex-[1_0_12.5rem] bg-accent font-semibold text-accent-foreground hover:bg-accent hover:text-accent-foreground",
                drag?.id === tab.id && "opacity-50",
                showDrop &&
                  "before:absolute before:inset-y-1 before:-start-[3px] before:w-0.5 before:rounded-full before:bg-ring",
              )}
            >
              <a
                href={tab.href}
                data-tab-link
                aria-current={active ? "page" : undefined}
                title={label}
                draggable={false}
                onClick={(event) => {
                  // Ctrl/Cmd/Shift/middle click: the browser's own new tab or window (WT-3).
                  if (!isPlainClick(event)) return;
                  event.preventDefault();
                  openTab(router, tab);
                }}
                className={cn(
                  "flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-lg ps-3 focus-visible:-outline-offset-2",
                  active ? "pe-15" : "pe-3",
                )}
              >
                {tab.pinned ? (
                  <>
                    <PinIcon aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="sr-only">{t`Pinned:`} </span>
                  </>
                ) : null}
                <span className="truncate">{label}</span>
              </a>
              {/* Over the end of the label: always on the current tab, else on hover/focus. The
                  minimum width (min-w-32) keeps the middle of a tab clear of them; more tabs than
                  fit scroll, with a faded edge. */}
              <div
                className={cn(
                  "absolute inset-y-0 end-0 flex items-center gap-0.5 rounded-e-lg px-1",
                  active
                    ? "bg-accent"
                    : "invisible bg-muted group-focus-within:visible group-hover:visible pointer-coarse:visible",
                )}
              >
                <TabMenuButton tab={tab} label={label} />
                {canClose(state, tab) ? (
                  <button
                    type="button"
                    aria-label={t`Close ${label}`}
                    onClick={() => closeTab(router, tab.id)}
                    className={controlClass}
                  >
                    <XIcon aria-hidden="true" className="size-3.5" />
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {overflow.hidden > 0 ? <OpenPagesButton hidden={overflow.hidden} /> : null}
    </nav>
  );
}

/** "⋯" menu of a tab: the menu itself is a lazy chunk, loaded on hover, focus or first click. */
function TabMenuButton({ tab, label }: { tab: Tab; label: string }) {
  const { t } = useLingui();
  // How the first open happened: from the keyboard, the lazy menu focuses its first item.
  const [load, setLoad] = useState<"pointer" | "keyboard" | null>(null);
  const className = controlClass;
  const placeholder = (
    <button
      type="button"
      data-tab-menu
      aria-label={t`Options for ${label}`}
      aria-haspopup="menu"
      onPointerEnter={() => void TabMenu.preload()}
      onFocus={() => void TabMenu.preload()}
      // detail 0: Enter/Space, or Shift+F10 / the ContextMenu key (a synthetic click).
      onClick={(event) => setLoad(event.detail === 0 ? "keyboard" : "pointer")}
      className={className}
    >
      <EllipsisIcon aria-hidden="true" className="size-3.5" />
    </button>
  );
  if (!load) return placeholder;
  return (
    <Suspense fallback={placeholder}>
      <TabMenu tab={tab} label={label} className={className} focusFirstItem={load === "keyboard"} />
    </Suspense>
  );
}
