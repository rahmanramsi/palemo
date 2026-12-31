import { useEffect } from "react";

import { isApiError } from "@/api/client";
import { pageScroller } from "@/app/shell/page-scroller";
import { useDocumentEntityTitle } from "@/app/shell/use-page-title";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statusesShownAsNotAvailableWithoutRevealingExistence = [400, 403, 404, 422];
const gapAboveDetailBarPx = 12;
const topBarClearancePx = 72;

export function isRecordId(value: string | undefined): boolean {
  return value !== undefined && UUID_RE.test(value);
}

export function isUnavailableError(error: unknown): boolean {
  return (
    isApiError(error) && statusesShownAsNotAvailableWithoutRevealingExistence.includes(error.status)
  );
}

let skeletonHeadingFocusPath: string | null = null;

export function noteSkeletonHeadingFocus() {
  skeletonHeadingFocusPath = window.location.pathname;
}

function takeSkeletonHeadingFocus(): boolean {
  const path = skeletonHeadingFocusPath;
  skeletonHeadingFocusPath = null;
  return path === window.location.pathname;
}

export function useTakeOverHeadingFocus(headingId: string) {
  useEffect(() => {
    if (!takeSkeletonHeadingFocus()) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    document.getElementById(headingId)?.focus({ preventScroll: true });
  }, [headingId]);
}

export function useDetailDocumentTitle(name: string | undefined, module: string) {
  useDocumentEntityTitle(name ? `${name} – ${module}` : undefined);
}

export function useKeepFocusAboveBar(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = document.activeElement;
        if (!(el instanceof HTMLElement) || !el.closest("#main")) return;
        if (el.closest("[data-detail-bar], [data-description-editor]")) return;
        if (!el.matches("input, textarea, select, [contenteditable='true'], [role='combobox']"))
          return;
        const bar = [...document.querySelectorAll<HTMLElement>("[data-detail-bar]")]
          .map((b) => b.getBoundingClientRect())
          .find((r) => r.height > 0);
        if (!bar) return;
        const vv = window.visualViewport;
        const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
        const barHiddenBehindKeyboard = bar.top >= visibleBottom;
        if (barHiddenBehindKeyboard) return;
        const field = el.getBoundingClientRect();
        const wholeFieldWithHelper = (
          el.closest("[data-slot=field]") ?? el
        ).getBoundingClientRect();
        const shift = Math.min(
          wholeFieldWithHelper.bottom - bar.top + gapAboveDetailBarPx,
          field.top - topBarClearancePx,
        );
        if (shift > 0) pageScroller().scrollBy({ top: shift });
      });
    };
    document.addEventListener("focusin", check);
    document.addEventListener("input", check);
    window.visualViewport?.addEventListener("resize", check);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", check);
      document.removeEventListener("input", check);
      window.visualViewport?.removeEventListener("resize", check);
    };
  }, [enabled]);
}

export function useDetailBarHeight(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const update = () => {
      const bar = [...document.querySelectorAll<HTMLElement>("[data-detail-bar]")]
        .map((b) => b.getBoundingClientRect().height)
        .find((h) => h > 0);
      if (bar) root.style.setProperty("--detail-bar-h", `${Math.ceil(bar)}px`);
      else root.style.removeProperty("--detail-bar-h");
    };
    update();
    const observer = new ResizeObserver(update);
    document.querySelectorAll("[data-detail-bar]").forEach((b) => observer.observe(b));
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--detail-bar-h");
    };
  }, [enabled]);
}

export function useRecordPageDocumentTitle(
  name: string | undefined,
  page: string,
  module?: string,
) {
  useDocumentEntityTitle(name ? [name, page, module].filter(Boolean).join(" – ") : undefined);
}
