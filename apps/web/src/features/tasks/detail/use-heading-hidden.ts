import { useEffect, useState } from "react";

import { pageScroller } from "@/app/shell/page-scroller";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

export function useHeadingScrolledAway(): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const scroller = pageScroller();
    let frame = 0;
    const check = () => {
      frame = 0;
      const heading = document.getElementById(PAGE_HEADING_ID);
      const area = heading?.classList.contains("sr-only") ? heading.parentElement : heading;
      const bar = document.querySelector('[data-slot="page-top-bar"]');
      if (!area || !bar) return;
      setAway(area.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(check);
    };
    check();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return away;
}
