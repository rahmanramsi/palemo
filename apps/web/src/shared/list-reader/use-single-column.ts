import { useLayoutEffect, useState, type RefObject } from "react";

const twoColumnsFromRem = 44;

export function useSingleColumn(
  rootRef: RefObject<HTMLElement | null>,
  phone: boolean,
): { single: boolean; measured: boolean } {
  const [narrow, setNarrow] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const width = root.getBoundingClientRect().width;
      if (width === 0) return;
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setNarrow(width < twoColumnsFromRem * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [rootRef]);
  return { single: phone || (narrow ?? false), measured: narrow !== null };
}
