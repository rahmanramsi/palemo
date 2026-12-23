import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { cn } from "cn";
import { PanelLeftIcon } from "lucide-react";

import { showsTabletPanelToggle } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { setTabletPanel } from "@/app/shell/tablet-panel";
import { Button } from "@/components/ui/button";

export const SHELL_PANEL_ID = "shell-panel";

export function ShellPanelButton({ className }: { className?: string }) {
  const { t } = useLinguiMacro();
  const { width, space, tabletPanelOpen, drawerOpen, setDrawerOpen } = useShellState();
  if (width === "phone") {
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label={t`Open navigation`}
        aria-expanded={drawerOpen}
        aria-haspopup="dialog"
        className={cn("shrink-0", className)}
        onClick={() => setDrawerOpen(true)}
      >
        <PanelLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
      </Button>
    );
  }
  if (!showsTabletPanelToggle(width, space)) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={tabletPanelOpen ? t`Hide panel` : t`Show panel`}
      aria-expanded={tabletPanelOpen}
      aria-controls={tabletPanelOpen ? SHELL_PANEL_ID : undefined}
      className={cn("shrink-0", className)}
      onClick={() => setTabletPanel(!tabletPanelOpen)}
    >
      <PanelLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
    </Button>
  );
}
