// Lazy-load this module (see responsive-dialog.tsx).
import type { ReactNode, RefObject } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/shared/lib/utils";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { UnsavedTextProvider, useUnsavedTextTracker } from "@/shared/overlays/unsaved-text";

export type SideSheetProps = {
  /** Driven by a URL search param (useOverlayParam). */
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  dirty?: boolean;
  /** Use OverlayBody + OverlayFooter. */
  children: ReactNode;
  finalFocus?: RefObject<HTMLElement | null>;
  className?: string | undefined;
};

/**
 * Right-hand sheet for desktop (UX §8.2): edit one record or pick people while the list stays
 * visible. On phones the guideline is a route instead; if it is rendered there anyway it fills the
 * screen width.
 */
export function SideSheet({
  open,
  onClose,
  title,
  description,
  dirty = false,
  children,
  finalFocus,
  className,
}: SideSheetProps) {
  const [unsavedText, reportUnsavedText] = useUnsavedTextTracker();
  return (
    <UnsavedTextProvider value={reportUnsavedText}>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <SheetContent
          side="right"
          {...(finalFocus ? { finalFocus } : {})}
          className={cn(
            "w-full gap-0 pt-[env(safe-area-inset-top,0px)] data-[side=right]:w-full data-[side=right]:sm:max-w-md",
            className,
          )}
        >
          <SheetHeader className="shrink-0 pe-14">
            <SheetTitle className="font-heading text-lg font-semibold">{title}</SheetTitle>
            {description ? <SheetDescription>{description}</SheetDescription> : null}
          </SheetHeader>
          {children}
        </SheetContent>
      </Sheet>
      <DiscardChangesGuard dirty={(dirty || unsavedText) && open} />
    </UnsavedTextProvider>
  );
}

export default SideSheet;
