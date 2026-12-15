import { useEffect, type ComponentProps } from "react";

import { cn } from "@/shared/lib/utils";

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

function useKeepFocusedFieldVisible() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const scrollFieldBackAfterKeyboardShrinksViewport = () => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest('[data-slot="overlay-body"]')) {
        active.scrollIntoView({ block: "nearest" });
      }
    };
    viewport.addEventListener("resize", scrollFieldBackAfterKeyboardShrinksViewport);
    return () =>
      viewport.removeEventListener("resize", scrollFieldBackAfterKeyboardShrinksViewport);
  }, []);
}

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
