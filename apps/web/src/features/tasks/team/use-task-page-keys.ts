import { useEffect, useEffectEvent } from "react";

import { keyAreaOf } from "@/shared/list-reader/dom";

export function useTaskPageKeys({
  onCreate,
  onSearch,
}: {
  onCreate: () => void;
  onSearch: () => void;
}) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const run = event.key === "/" ? onSearch : event.key.toLowerCase() === "c" ? onCreate : null;
    if (!run || keyAreaOf(event.target, document.body) === null) return;
    event.preventDefault();
    run();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);
}
