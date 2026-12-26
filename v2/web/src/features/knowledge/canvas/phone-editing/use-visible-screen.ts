import { useSyncExternalStore } from "react";

const PINCHED = 1.01;

function subscribe(onChange: () => void) {
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", onChange);
  viewport?.addEventListener("scroll", onChange);
  window.addEventListener("resize", onChange);
  return () => {
    viewport?.removeEventListener("resize", onChange);
    viewport?.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
  };
}

function visible(): { top: number; height: number } {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale > PINCHED) return { top: 0, height: window.innerHeight };
  return { top: Math.round(viewport.offsetTop), height: Math.round(viewport.height) };
}

export function useVisibleScreen(): { top: number; height: number; below: number } {
  const top = useSyncExternalStore(subscribe, () => visible().top);
  const height = useSyncExternalStore(subscribe, () => visible().height);
  const below = useSyncExternalStore(subscribe, () => {
    const now = visible();
    return Math.max(0, Math.round(window.innerHeight - now.top - now.height));
  });
  return { top, height, below };
}
