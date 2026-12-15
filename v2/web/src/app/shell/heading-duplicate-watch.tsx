import { useLayoutEffect } from "react";

import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

export interface HeadingDuplicate {
  key: string;
  visible: boolean;
}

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
