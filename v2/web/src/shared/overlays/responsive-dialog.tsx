// Lazy-load this module (React.lazy or a lazily loaded feature component): it pulls in the Dialog
// and Drawer primitives, which must stay out of the shell's initial bundle.
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { useLingui } from "@lingui/react/macro";
import { XIcon } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { cn } from "@/shared/lib/utils";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { OverlayFormReadyContext } from "@/shared/overlays/form-ready";
import { MD_QUERY, useMediaQuery } from "@/shared/overlays/use-media-query";
import { UnsavedTextProvider, useUnsavedTextTracker } from "@/shared/overlays/unsaved-text";

export type ResponsiveDialogProps = {
  /** Driven by a URL search param (useOverlayParam), never by local state alone. */
  open: boolean;
  /** Close request (X, Esc, overlay click, swipe). Usually `overlay.close`. */
  onClose: () => void;
  /** Called once the close animation has finished (e.g. reset a form for the next opening). */
  onClosed?: () => void;
  title: ReactNode;
  description?: ReactNode;
  /** Form has unsaved changes: closing asks "Discard changes?" first. */
  dirty?: boolean;
  /** Use OverlayBody + OverlayFooter (optionally inside `<ApiForm className="contents">`). */
  children: ReactNode;
  /** Element to focus after closing when it is not the element that opened it. */
  finalFocus?: RefObject<HTMLElement | null>;
  /**
   * Element to focus on open. Default: the first enabled field of OverlayBody when opened by
   * keyboard or mouse, the popup itself when opened by touch (no surprise on-screen keyboard) or
   * when the form is still loading. The same rule applies to the Dialog and the Drawer, so focus
   * does not depend on width.
   */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string | undefined;
};

/**
 * Short form in a modal (UX §8.2): centered Dialog from `md`, bottom Drawer below it (max 90dvh,
 * inner scroll, sticky footer, always an X). Closable at any point of its animation. No stacked
 * modals except the discard confirmation.
 */
export function ResponsiveDialog({
  open,
  onClose,
  onClosed,
  title,
  description,
  dirty = false,
  children,
  finalFocus,
  initialFocus,
  className,
}: ResponsiveDialogProps) {
  const { t } = useLingui();
  // Dialog vs Drawer cannot both be mounted (they would duplicate the form), so this one place
  // needs a JS breakpoint; the value is read synchronously on first render (no flip).
  const desktop = useMediaQuery(MD_QUERY);
  const [unsavedText, reportUnsavedText] = useUnsavedTextTracker();
  const onOpenChange = (next: boolean) => {
    if (!next) onClose();
  };
  const onOpenChangeComplete = (next: boolean) => {
    if (!next) onClosed?.();
  };
  const headerRef = useRef<HTMLDivElement>(null);
  const openTypeRef = useRef("");
  const firstField = (openType: string): HTMLElement | boolean => {
    openTypeRef.current = openType;
    if (initialFocus?.current) return initialFocus.current;
    const header = headerRef.current;
    // The popup itself (not the X): screen readers start at the title, and the same element gets
    // focus at every width. Also used while the form is still loading.
    const popup = header?.closest<HTMLElement>(POPUP) ?? true;
    if (openType === "touch") return popup;
    return header?.parentElement?.querySelector<HTMLElement>(FIRST_FIELD) ?? popup;
  };
  const focusProps = { initialFocus: firstField, ...(finalFocus ? { finalFocus } : {}) };
  // A form that arrives after opening (useOverlayFormReady): its first field, by the same rule.
  const formReady = () => {
    if (openTypeRef.current === "touch" || initialFocus) return;
    requestAnimationFrame(() => {
      const header = headerRef.current;
      const popup = header?.closest<HTMLElement>(POPUP);
      if (!popup || document.activeElement !== popup) return;
      header?.parentElement?.querySelector<HTMLElement>(FIRST_FIELD)?.focus();
    });
  };

  return (
    <UnsavedTextProvider value={reportUnsavedText}>
      <OverlayFormReadyContext value={formReady}>
        {desktop ? (
          <Dialog
            open={open}
            onOpenChange={onOpenChange}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <DialogContent
              {...focusProps}
              className={cn(
                // overflow-hidden: makes the popup the scrollport of the sticky OverlayFooter; otherwise the
                // footer sticks relative to the (scroll-locked, possibly scrolled) page and overlaps the body.
                "flex max-h-[min(90dvh,48rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg",
                className,
              )}
            >
              <DialogHeader ref={headerRef} className="shrink-0 p-4 pe-14">
                <DialogTitle className="font-heading text-lg font-semibold">{title}</DialogTitle>
                {description ? <DialogDescription>{description}</DialogDescription> : null}
              </DialogHeader>
              {children}
            </DialogContent>
          </Dialog>
        ) : (
          <Drawer
            open={open}
            onOpenChange={onOpenChange}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <DrawerPrimitive.VirtualKeyboardProvider>
              <DrawerContent
                {...focusProps}
                // The base rule is scoped to the y axis, so the override must be too (same specificity).
                className={cn("data-[swipe-axis=y]:[--drawer-content-max-height:90dvh]", className)}
              >
                <DrawerHeader
                  ref={headerRef}
                  className="relative pe-14 pb-3 text-left group-data-[swipe-axis=y]/drawer-popup:text-left"
                >
                  <DrawerTitle className="font-heading text-lg font-semibold">{title}</DrawerTitle>
                  {/* With the keyboard open (short viewport) the description gives its room to the
                    form; it stays the popup's accessible description. */}
                  {description ? (
                    <DrawerDescription className="line-clamp-3 [@media(max-height:32rem)]:sr-only">
                      {description}
                    </DrawerDescription>
                  ) : null}
                  <DrawerClose
                    render={
                      <Button variant="ghost" size="icon" className="absolute top-2 right-2" />
                    }
                  >
                    <XIcon aria-hidden="true" />
                    <span className="sr-only">{t`Close`}</span>
                  </DrawerClose>
                </DrawerHeader>
                {children}
              </DrawerContent>
            </DrawerPrimitive.VirtualKeyboardProvider>
          </Drawer>
        )}
      </OverlayFormReadyContext>
      <DiscardChangesGuard dirty={(dirty || unsavedText) && open} />
    </UnsavedTextProvider>
  );
}

const POPUP = '[data-slot="dialog-content"], [data-slot="drawer-popup"]';
const FIRST_FIELD =
  '[data-slot="overlay-body"] :is(input:not([type="hidden"]), textarea, select, [role="combobox"]):not(:disabled, [aria-disabled="true"], [readonly])';

export default ResponsiveDialog;
