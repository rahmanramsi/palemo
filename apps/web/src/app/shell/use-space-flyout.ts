import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { SpaceFlyout } from "@/app/shell/space-flyout";

export type SpaceFlyoutComponent = typeof SpaceFlyout;

const spaceLinkFocused = () =>
  document.activeElement?.closest("[data-space-link]")?.getAttribute("data-space-link") ?? null;

let loaded: SpaceFlyoutComponent | null = null;

export function useSpaceFlyout(): SpaceFlyoutComponent | null {
  const [flyout, setFlyout] = useState<SpaceFlyoutComponent | null>(() => loaded);
  const focused = useRef<string | null>(null);

  useEffect(() => {
    if (loaded) return;
    let wanted = true;
    void import("@/app/shell/space-flyout").then(
      (module) => {
        loaded = module.SpaceFlyout;
        if (!wanted) return;
        focused.current = spaceLinkFocused();
        setFlyout(() => module.SpaceFlyout);
      },
      () => undefined,
    );
    return () => {
      wanted = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (!flyout || !focused.current) return;
    document
      .querySelector<HTMLElement>(`[data-space-link="${focused.current}"]`)
      ?.focus({ preventScroll: true });
    focused.current = null;
  }, [flyout]);

  return flyout;
}
