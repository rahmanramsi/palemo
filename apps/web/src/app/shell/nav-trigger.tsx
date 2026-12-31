import { useLingui } from "@lingui/react/macro";
import { MenuIcon } from "lucide-react";

import { useAnythingWaiting } from "@/app/shell/badge-counts";
import { useShellState } from "@/app/shell/shell-state";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";

export function NavTrigger() {
  const { t } = useLingui();
  const { viewer } = useShellState();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const waiting = useAnythingWaiting(viewer);
  if (!isMobile) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      data-slot="nav-trigger"
      aria-haspopup="dialog"
      aria-expanded={openMobile}
      aria-label={waiting ? t`Open navigation, items waiting` : t`Open navigation`}
      onClick={() => setOpenMobile(true)}
      className="relative -ms-2.5 size-11 shrink-0"
    >
      <MenuIcon aria-hidden="true" />
      {waiting ? <WaitingDot className="end-2.5 top-2.5 ring-background" /> : null}
    </Button>
  );
}
