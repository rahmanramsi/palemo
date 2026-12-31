import * as React from "react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import SidebarTooltips from "@/components/ui/sidebar-tooltips";
import { cn } from "@/shared/lib/utils";

export default function SidebarSheet({
  open,
  onOpenChange,
  side,
  dir,
  label,
  finalFocus,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  side: "left" | "right";
  label: string;
  finalFocus?: React.ComponentProps<typeof SheetContent>["finalFocus"];
}) {
  const [root, setRoot] = React.useState<HTMLElement | null>(null);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        dir={dir}
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        showCloseButton={false}
        finalFocus={finalFocus}
        className={cn(
          "gap-0 overflow-hidden overscroll-contain bg-sidebar p-0 pt-[env(safe-area-inset-top,0px)] text-sidebar-foreground data-[side=left]:w-[min(20rem,calc(100vw-3rem))]",
          className,
        )}
        side={side}
      >
        <SheetTitle className="sr-only">{label}</SheetTitle>
        <div ref={setRoot} className="flex min-h-0 w-full flex-1 flex-col" {...props}>
          {children}
        </div>
        {root ? <SidebarTooltips root={root} /> : null}
      </SheetContent>
    </Sheet>
  );
}
