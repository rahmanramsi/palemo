import { useLayoutEffect, useState, type RefObject } from "react";

const NARROW_BAR_REM = 40;

export function useNarrowBar(insideBar: RefObject<HTMLElement | null>): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const bar = insideBar.current?.closest('[data-slot="page-top-bar"]');
    if (!bar) return;
    const check = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      setNarrow(bar.getBoundingClientRect().width < NARROW_BAR_REM * rem);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [insideBar]);
  return narrow;
}
