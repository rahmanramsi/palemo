import { useEffect, type ComponentProps } from "react";

import { cn } from "@/shared/lib/utils";

// Layout slots shared by ResponsiveDialog and SideSheet. Put them directly inside the overlay, or
// inside a `<ApiForm className="contents">` so the form does not break the flex layout.

/** Scrolling content area: scroll stays inside the overlay (no pull-to-refresh, no page scroll). */
export function OverlayBody({ className, ...props }: ComponentProps<"div">) {
  useKeepFocusedFieldVisible();
  return (
    <div
      data-slot="overlay-body"
      className={cn(
        "grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain px-4 pt-1 pb-4",
        className,
      )}
      {...props}
    />
  );
}

/**
 * When the on-screen keyboard opens it shrinks the visual viewport after the field got focus, so
 * the field can end up under the keyboard or the footer. Scroll it back into the body's view.
 */
function useKeepFocusedFieldVisible() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const onResize = () => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest('[data-slot="overlay-body"]')) {
        active.scrollIntoView({ block: "nearest" });
      }
    };
    viewport.addEventListener("resize", onResize);
    return () => viewport.removeEventListener("resize", onResize);
  }, []);
}

/**
 * Sticky action row; respects the home-indicator safe area (not while a short viewport says the
 * keyboard is open). Buttons share one row on phones too, so the footer stays one button high;
 * they wrap only when the labels do not fit. Primary action last (right).
 */
export function OverlayFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="overlay-footer"
      className={cn(
        "sticky bottom-0 flex shrink-0 flex-row flex-wrap justify-end gap-2 border-t border-border bg-popover px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] max-md:*:min-w-fit max-md:*:flex-1 md:rounded-b-xl [@media(max-height:32rem)]:pb-3",
        className,
      )}
      {...props}
    />
  );
}
