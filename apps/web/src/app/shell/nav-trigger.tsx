import { useLingui } from "@lingui/react/macro";
import { MenuIcon } from "lucide-react";

import { AdminBadge } from "@/app/shell/admin-badge";
import { useAnythingWaiting } from "@/app/shell/badge-counts";
import { FoldButton } from "@/app/shell/fold-button";
import { useShellState } from "@/app/shell/shell-state";
import { WaitingDot } from "@/app/shell/waiting-dot";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";

export function useNavTriggerShown(): boolean {
  const { isMobile, open } = useSidebar();
  return isMobile || !open;
}

export function NavTrigger() {
  const { t } = useLingui();
  const { viewer, space } = useShellState();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const inConsole = space === "console";
  const waiting = useAnythingWaiting(viewer) && !inConsole;
  const shown = useNavTriggerShown();
  if (!shown) return null;
  const badge = inConsole ? <AdminBadge /> : null;
  if (!isMobile) {
    return (
      <span className="-ms-1.5 flex shrink-0 items-center gap-2">
        <FoldButton />
        {badge}
      </span>
    );
  }
  return (
    <>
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
      {badge ? <span className="me-1.5 flex shrink-0">{badge}</span> : null}
    </>
  );
}
