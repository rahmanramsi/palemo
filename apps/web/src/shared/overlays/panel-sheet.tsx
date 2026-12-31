import { useLingui } from "@lingui/react/macro";
import { XIcon } from "lucide-react";
import type { ReactNode, RefObject } from "react";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { MD_QUERY, useMediaQuery } from "@/shared/overlays/use-media-query";

export function PanelSheet({
  open,
  onClose,
  title,
  description,
  finalFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  finalFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const besideContent = useMediaQuery(MD_QUERY);
  const onOpenChange = (next: boolean) => {
    if (!next) onClose();
  };
  const focus = finalFocus ? { finalFocus } : {};
  const body = (
    <div
      data-slot="panel-sheet-body"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
    >
      {children}
    </div>
  );
  if (besideContent) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          {...focus}
          className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        >
          <SheetHeader className="shrink-0 pe-14">
            <SheetTitle className="font-heading text-base font-semibold">{title}</SheetTitle>
            {description ? <SheetDescription>{description}</SheetDescription> : null}
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent {...focus} className="data-[swipe-axis=y]:[--drawer-content-max-height:92dvh]">
        <DrawerHeader className="relative pe-14 pb-3 text-left group-data-[swipe-axis=y]/drawer-popup:text-left">
          <DrawerTitle className="font-heading text-base font-semibold">{title}</DrawerTitle>
          {description ? (
            <DrawerDescription className="line-clamp-2">{description}</DrawerDescription>
          ) : null}
          <DrawerClose
            render={<Button variant="ghost" size="icon" className="absolute top-2 right-2" />}
          >
            <XIcon aria-hidden="true" />
            <span className="sr-only">{t`Close`}</span>
          </DrawerClose>
        </DrawerHeader>
        {body}
      </DrawerContent>
    </Drawer>
  );
}
