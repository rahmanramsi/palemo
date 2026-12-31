import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export function useRoom(area: RefObject<HTMLElement | null>, paused: boolean): number {
  const [room, setRoom] = useState(0);
  const waits = useRef(paused);
  useLayoutEffect(() => {
    waits.current = paused;
  }, [paused]);
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    const measure = () => {
      if (!waits.current) setRoom(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [area]);
  return room;
}
