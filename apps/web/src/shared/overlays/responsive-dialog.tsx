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
import { DiscardChangesGuard, type DiscardCancelRequest } from "@/shared/overlays/discard-guard";
import { OverlayFormReadyContext } from "@/shared/overlays/form-ready";
import { MD_QUERY, useMediaQuery } from "@/shared/overlays/use-media-query";
import { UnsavedTextProvider, useUnsavedTextTracker } from "@/shared/overlays/unsaved-text";

export type ResponsiveDialogProps = {
  open: boolean;
  onClose: () => void;
  onClosed?: () => void;
  title: ReactNode;
  description?: ReactNode;
  dirty?: boolean;
  cancel?: DiscardCancelRequest;
  children: ReactNode;
  finalFocus?: RefObject<HTMLElement | null>;
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string | undefined;
};

export function ResponsiveDialog({
  open,
  onClose,
  onClosed,
  title,
  description,
  dirty = false,
  cancel,
  children,
  finalFocus,
  initialFocus,
  className,
}: ResponsiveDialogProps) {
  const { t } = useLingui();
  const mountDialogNotDrawer = useMediaQuery(MD_QUERY);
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
    const popup = header?.closest<HTMLElement>(POPUP) ?? true;
    if (openType === "touch") return popup;
    return header?.parentElement?.querySelector<HTMLElement>(FIRST_FIELD) ?? popup;
  };
  const focusProps = { initialFocus: firstField, ...(finalFocus ? { finalFocus } : {}) };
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
        {mountDialogNotDrawer ? (
          <Dialog
            open={open}
            onOpenChange={onOpenChange}
            onOpenChangeComplete={onOpenChangeComplete}
          >
            <DialogContent
              {...focusProps}
              className={cn(
                "top-[8dvh] flex max-h-[min(84dvh,48rem)] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-lg",
                className,
              )}
            >
              <DialogHeader ref={headerRef} className="shrink-0 p-4 pe-14">
                <DialogTitle className="font-heading text-base font-semibold">{title}</DialogTitle>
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
                className={cn("data-[swipe-axis=y]:[--drawer-content-max-height:92dvh]", className)}
              >
                <DrawerHeader
                  ref={headerRef}
                  className="relative pe-14 pb-3 text-left group-data-[swipe-axis=y]/drawer-popup:text-left"
                >
                  <DrawerTitle className="font-heading text-base font-semibold">
                    {title}
                  </DrawerTitle>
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
      <DiscardChangesGuard dirty={(dirty || unsavedText) && open} {...(cancel ? { cancel } : {})} />
    </UnsavedTextProvider>
  );
}

const POPUP = '[data-slot="dialog-content"], [data-slot="drawer-popup"]';
const FIRST_FIELD =
  '[data-slot="overlay-body"] :is(input:not([type="hidden"]), textarea, select, [role="combobox"]):not(:disabled, [aria-disabled="true"], [readonly])';

export default ResponsiveDialog;
