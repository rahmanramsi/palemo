import { useEffect, useState } from "react";

import { Tooltip, TooltipContent } from "@/components/ui/tooltip";

const ANCHORS = "[data-sidebar-tooltip]";
const SHOW_DELAY_MS = 400;
const STAY_WARM_MS = 300;

const anchorOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(ANCHORS) : null;

export default function SidebarTooltips({ root }: { root: HTMLElement }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [label, setLabel] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wanted: HTMLElement | null = null;
    let shown = false;
    let hovered = false;
    let hiddenAt = Number.NEGATIVE_INFINITY;
    const show = () => {
      if (!wanted) return;
      shown = true;
      setLabel(wanted.dataset["sidebarTooltip"] ?? "");
      setAnchor(wanted);
    };
    const hide = () => {
      clearTimeout(timer);
      if (shown) hiddenAt = performance.now();
      shown = false;
      wanted = null;
      setAnchor(null);
    };
    const want = (next: HTMLElement, delay: number) => {
      const warm = shown || performance.now() - hiddenAt < STAY_WARM_MS;
      clearTimeout(timer);
      wanted = next;
      timer = setTimeout(show, warm ? 0 : delay);
    };
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const next = anchorOf(event.target);
      if (next === wanted && hovered) return;
      if (next?.dataset["sidebarTooltipOn"] === "focus") return hide();
      if (next === wanted) return;
      hovered = true;
      if (next) want(next, SHOW_DELAY_MS);
      else hide();
    };
    const onFocusIn = (event: FocusEvent) => {
      const next = anchorOf(event.target);
      hovered = false;
      if (next?.matches(":focus-visible")) want(next, 0);
      else hide();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    root.addEventListener("pointerover", onPointerOver);
    root.addEventListener("pointerleave", hide);
    root.addEventListener("pointerdown", hide);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", hide);
    root.addEventListener("scroll", hide, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      root.removeEventListener("pointerover", onPointerOver);
      root.removeEventListener("pointerleave", hide);
      root.removeEventListener("pointerdown", hide);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", hide);
      root.removeEventListener("scroll", hide, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [root]);

  return (
    <Tooltip open={anchor !== null}>
      <TooltipContent anchor={anchor} side="right">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
