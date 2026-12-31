import { useLingui } from "@lingui/react/macro";
import { XIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

export type PanelName = "comments" | "history" | "info" | "activity" | "contents";

export function DocumentPanel({
  panel,
  title,
  phone,
  onClose,
  children,
}: {
  panel: PanelName | null;
  title: string;
  phone: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (panel && !phone && !root.current?.contains(document.activeElement))
      root.current?.focus({ preventScroll: true });
  }, [panel, phone]);
  const close = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={t`Close`}
      className="ms-auto text-muted-foreground pointer-coarse:size-11"
      onClick={onClose}
    >
      <XIcon aria-hidden="true" />
    </Button>
  );
  if (phone) {
    return (
      <Sheet
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <SheetContent
          showCloseButton={false}
          className="gap-0 data-[side=right]:w-full data-[side=right]:border-0 data-[side=right]:sm:max-w-none"
        >
          <div className="flex h-14 shrink-0 items-center border-b ps-4 pe-1.5">
            <SheetTitle className="text-base font-medium">{title}</SheetTitle>
            {close}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
            {children}
          </div>
        </SheetContent>
      </Sheet>
    );
  }
  if (!panel) return null;
  return (
    <aside
      ref={root}
      tabIndex={-1}
      aria-label={title}
      data-slot="document-panel"
      className="flex w-85 shrink-0 flex-col border-s bg-card outline-none max-lg:absolute max-lg:inset-y-0 max-lg:end-0 max-lg:z-20 max-lg:shadow-lg"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex h-11 shrink-0 items-center ps-4 pe-2">
        <h2 className="font-medium">{title}</h2>
        {close}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-3 overflow-y-auto overscroll-contain px-4 pt-1 pb-4">
        {children}
      </div>
    </aside>
  );
}
