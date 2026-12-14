import { useLayoutEffect } from "react";

import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

export interface HeadingDuplicate {
  key: string;
  visible: boolean;
}

/**
 * Reports (via `onChange`) whether the top bar's `text` is already said on screen below the top
 * bar: the page's <h1> (#page-heading) reads `text`, or a detail breadcrumb is visible (it starts
 * from the area and names the path, so the area name above it only repeats it, F-r7-021; the
 * breadcrumb shows from lg, below lg the top bar keeps the name). Both can mount after data loads,
 * so a MutationObserver on <main> waits for them. The first report for a key is measured in a layout
 * effect, before paint, so the top bar never shows and then hides its text after a navigation
 * (F-r8-019); the IntersectionObserver keeps it current on scroll. Renders nothing; loaded lazily
 * by the top bar to keep the entry chunk small.
 */
export default function HeadingDuplicateWatch({
  watchKey,
  text,
  onChange,
}: {
  watchKey: string;
  text: string;
  onChange: (value: HeadingDuplicate) => void;
}) {
  useLayoutEffect(() => {
    const main = document.getElementById("main");
    if (!main || typeof IntersectionObserver === "undefined") {
      onChange({ key: watchKey, visible: false });
      return;
    }
    let io: IntersectionObserver | undefined;
    // `undefined` until the first watch(), so a page with neither element still reports once.
    let observed: [Element | null, Element | null] | undefined;
    const header = Math.round(
      document.querySelector("[data-slot=top-bar]")?.getBoundingClientRect().height ?? 56,
    );
    const watch = () => {
      const heading = document.getElementById(PAGE_HEADING_ID);
      const crumbs = main.querySelector("[data-slot=detail-breadcrumb]");
      if (observed && heading === observed[0] && crumbs === observed[1]) return;
      io?.disconnect();
      observed = [heading, crumbs];
      if (!heading && !crumbs) return onChange({ key: watchKey, visible: false });
      const seen = new Map<Element, boolean>();
      // Same test as the observer below (below the top bar, inside the viewport), measured now.
      const onScreen = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return rect.bottom > header && rect.top < window.innerHeight && rect.height > 0;
      };
      if (heading) seen.set(heading, onScreen(heading));
      if (crumbs) seen.set(crumbs, onScreen(crumbs));
      const report = () => {
        const headingSays =
          heading !== null && heading.textContent?.trim() === text && seen.get(heading) === true;
        const crumbsShown = crumbs !== null && seen.get(crumbs) === true;
        onChange({ key: watchKey, visible: headingSays || crumbsShown });
      };
      report();
      io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
          report();
        },
        { rootMargin: `-${header}px 0px 0px 0px` },
      );
      if (heading) io.observe(heading);
      if (crumbs) io.observe(crumbs);
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(main, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io?.disconnect();
    };
  }, [watchKey, text, onChange]);
  return null;
}
