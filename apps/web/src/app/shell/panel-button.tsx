import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import { cn } from "cn";
import { PanelLeftIcon } from "lucide-react";

import { useBadgeCounts } from "@/app/shell/badge-counts";
import { anythingWaiting, showsTabletPanelToggle } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { setTabletPanel } from "@/app/shell/tablet-panel";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { Button } from "@/components/ui/button";

export const SHELL_PANEL_ID = "shell-panel";

function OpenNavigationButton({ className }: { className?: string | undefined }) {
  const { t } = useLinguiMacro();
  const { viewer, drawerOpen, setDrawerOpen } = useShellState();
  const waiting = anythingWaiting(useBadgeCounts(viewer));
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={waiting ? t`Open navigation, items waiting` : t`Open navigation`}
      aria-expanded={drawerOpen}
      aria-haspopup="dialog"
      className={cn("shrink-0", className)}
      onClick={() => setDrawerOpen(true)}
    >
      <span className="relative">
        <PanelLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
        {waiting ? <WaitingDot className="-end-1.5 -top-1.5 bg-primary ring-background" /> : null}
      </span>
    </Button>
  );
}

export function ShellPanelButton({ className }: { className?: string }) {
  const { t } = useLinguiMacro();
  const { width, space, tabletPanelOpen } = useShellState();
  if (width === "phone") return <OpenNavigationButton className={className} />;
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
