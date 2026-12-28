import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { ShellColumns } from "@/app/shell/shell-columns";
import type { ShellFrameSlots } from "@/app/shell/shell-frame";
import { drawerPanelOf } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";

export default function ShellDrawer({ slots }: { slots: ShellFrameSlots }) {
  const { t } = useLinguiMacro();
  const { viewer, space, drawerOpen, drawerClosedByNavigation, setDrawerOpen } = useShellState();
  return (
    <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
      <SheetContent
        side="left"
        showCloseButton={false}
        finalFocus={() =>
          drawerClosedByNavigation
            ? (document.getElementById(PAGE_HEADING_ID) ?? document.getElementById("main"))
            : true
        }
        className="w-auto max-w-[calc(100vw-1.5rem)] flex-row gap-0 overflow-hidden border-sidebar-border bg-sidebar p-0 data-[side=left]:w-auto"
      >
        <SheetTitle className="sr-only">{t`Navigation`}</SheetTitle>
        <ShellColumns slots={slots} panel={viewer ? drawerPanelOf(viewer, space) : null} inDrawer />
      </SheetContent>
    </Sheet>
  );
}
