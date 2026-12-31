import { PanelRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { SidePanelState } from "@/shared/detail/side-panel-state";
import { cn } from "@/shared/lib/utils";

export const sidePanelColumnsClass = "grid-cols-[minmax(0,1fr)_16.25rem]";

export function SidePanelToggle({
  state,
  panelId,
  label,
}: {
  state: SidePanelState;
  panelId: string;
  label: string;
}) {
  if (!state.fits) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={label}
            aria-expanded={state.open}
            aria-controls={panelId}
            onClick={state.toggle}
          />
        }
      >
        <PanelRightIcon aria-hidden="true" className="rtl:-scale-x-100" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function SidePanel({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <aside
      id={id}
      aria-label={label}
      className={cn("sticky top-0 flex h-(--page-h) min-w-0 flex-col border-s", className)}
    >
      <ScrollArea className="flex-1" viewportProps={{ className: "ps-4 pe-2 pt-3 pb-6" }}>
        {children}
      </ScrollArea>
    </aside>
  );
}
