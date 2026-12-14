// Detail-page helpers with no UI: document title (D-18), heading focus, focus above bars and id checks.
import { useEffect } from "react";

import { isApiError } from "@/api/client";
import { useDocumentEntityTitle } from "@/app/shell/use-page-title";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every record id is a UUID: a malformed id can never exist, so it is "not available". */
export function isRecordId(value: string | undefined): boolean {
  return value !== undefined && UUID_RE.test(value);
}

/**
 * Errors that mean "this record is not available to you" (D-26): 404 (missing, deleted, other
 * tenant), 403 (no access: shown the same so the record's existence is not revealed) and 400/422
 * (a malformed id in the path can never succeed, so it is not offered a retry).
 */
export function isUnavailableError(error: unknown): boolean {
  return isApiError(error) && [400, 403, 404, 422].includes(error.status);
}

// The skeleton's hidden <h1> received focus after a navigation (UX §5.2): when the record arrives
// that heading is gone, so the loaded page's <h1> takes the focus over (unless the user moved on).
// Keyed to the path it happened on: if that record ends in the unavailable/error fallback instead,
// a DetailPage mounted later on another path does not inherit a stale take-over.
let skeletonHeadingFocusPath: string | null = null;

/** onFocus of DetailSkeleton's <h1>. */
export function noteSkeletonHeadingFocus() {
  skeletonHeadingFocusPath = window.location.pathname;
}

/** DetailPage: on mount, move focus to `headingId` if it was on the skeleton's (now removed) <h1>. */
export function useTakeOverHeadingFocus(headingId: string) {
  useEffect(() => {
    const path = skeletonHeadingFocusPath;
    skeletonHeadingFocusPath = null;
    if (path !== window.location.pathname) return;
    const active = document.activeElement;
    // Focus on a removed element falls back to <body>; anything else means the user moved on.
    if (active && active !== document.body) return;
    document.getElementById(headingId)?.focus({ preventScroll: true });
  }, [headingId]);
}

/** `document.title` = "<name> – <module> – Palemo" while the detail is mounted (D-18). */
export function useDetailDocumentTitle(name: string | undefined, module: string) {
  useDocumentEntityTitle(name ? `${name} – ${module}` : undefined);
}

/**
 * D-23: a sticky detail bar (`[data-detail-bar]`) never covers the focused field. scroll-padding
 * (base.css) handles focus moves; this also covers a field that grows while typing and the phone
 * keyboard opening (visualViewport resize): the field is scrolled to just above the bar.
 */
export function useKeepFocusAboveBar(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const check = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = document.activeElement;
        if (!(el instanceof HTMLElement) || !el.closest("#main") || el.closest("[data-detail-bar]"))
          return;
        if (!el.matches("input, textarea, select, [contenteditable='true'], [role='combobox']"))
          return;
        const bar = [...document.querySelectorAll<HTMLElement>("[data-detail-bar]")]
          .map((b) => b.getBoundingClientRect())
          .find((r) => r.height > 0);
        if (!bar) return;
        const vv = window.visualViewport;
        const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
        // Bar hidden behind the keyboard: the browser already keeps the field above the keyboard.
        if (bar.top >= visibleBottom) return;
        const field = el.getBoundingClientRect();
        // The whole form field (label, control, helper, error), not only the control: the helper
        // ("Required to request a revision or reject") must not sit under the bar (F-r7-041).
        const group = (el.closest("[data-slot=field]") ?? el).getBoundingClientRect();
        // Never past the field's top (a tall textarea keeps its start under the top bar's edge).
        const shift = Math.min(group.bottom - bar.top + 12, field.top - 72);
        if (shift > 0) window.scrollBy({ top: shift });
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

/**
 * D-23 (F-r3-030): keeps `--detail-bar-h` on <html> equal to the visible detail bar's height, so
 * the space reserved under the page and the scroll padding (base.css) match the real bar, also
 * when its buttons wrap to a second row. Removed when no bar is shown.
 */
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

/**
 * Pages about one record that are not its detail page (edit forms, a division's overview):
 * `document.title` = "<name> – <page> – <module> – Palemo" once the name is known (D-18, F-r5-031),
 * e.g. "Launch plan – Edit – Projects – Palemo". Until then the route title is used.
 */
export function useRecordPageDocumentTitle(
  name: string | undefined,
  page: string,
  module?: string,
) {
  useDocumentEntityTitle(name ? [name, page, module].filter(Boolean).join(" – ") : undefined);
}
