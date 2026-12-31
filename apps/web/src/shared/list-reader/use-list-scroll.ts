import { useEffect, useLayoutEffect, type RefObject } from "react";

import { recallList, rememberList } from "@/shared/list-reader/list-memory";

const giveUpAfterMs = 5000;
const userScrollEvents = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

export function useListScroll(scrollRef: RefObject<HTMLDivElement | null>, name: string) {
  useLayoutEffect(() => {
    const view = scrollRef.current;
    const content = view?.firstElementChild;
    if (!view || !content) return;
    const target = recallList(name).top;
    view.scrollTop = target;
    if (view.scrollTop >= target - 1) return;
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      userScrollEvents.forEach((type) => view.removeEventListener(type, stop));
    };
    const observer = new ResizeObserver(() => {
      view.scrollTop = target;
      if (view.scrollTop >= target - 1) stop();
    });
    const timer = window.setTimeout(stop, giveUpAfterMs);
    observer.observe(content);
    userScrollEvents.forEach((type) => view.addEventListener(type, stop, { passive: true }));
    return stop;
  }, [scrollRef, name]);

  useEffect(() => {
    const view = scrollRef.current;
    if (!view) return;
    const save = () => rememberList(name, { top: view.scrollTop });
    view.addEventListener("scroll", save, { passive: true });
    return () => view.removeEventListener("scroll", save);
  }, [scrollRef, name]);
}
