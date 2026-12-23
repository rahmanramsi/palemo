import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { takeNavigationFocus } from "@/app/shell/navigation-focus";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

export function useFocusHeadingOnNavigate() {
  const router = useRouter();
  useEffect(
    () =>
      router.subscribe("onResolved", (event) => {
        if (!event.pathChanged || !event.fromLocation) return;
        const claimed = takeNavigationFocus();
        if (claimed) {
          claimed.focus({ preventScroll: true });
          return;
        }
        const hash = event.toLocation.hash;
        const section = hash ? document.getElementById(decodeURIComponent(hash)) : null;
        if (section) {
          if (section.tabIndex < 0 && !section.hasAttribute("tabindex")) section.tabIndex = -1;
          section.focus({ preventScroll: true });
          return;
        }
        const heading = document.getElementById(PAGE_HEADING_ID) ?? document.getElementById("main");
        heading?.focus({ preventScroll: true });
      }),
    [router],
  );
}
