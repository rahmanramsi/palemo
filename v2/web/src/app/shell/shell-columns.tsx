import { useLingui as useLinguiMacro } from "@lingui/react/macro";

import { useSession } from "@/app/session";
import { OrgPanel } from "@/app/shell/org-panel";
import { SHELL_PANEL_ID } from "@/app/shell/panel-button";
import { useActivePinId } from "@/app/shell/pins-section/active-pin";
import { Rail } from "@/app/shell/rail";
import { railCurrentOf, type InlinePanel } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import type { ShellFrameSlots } from "@/app/shell/shell-frame";
import { ScrollArea } from "@/components/ui/scroll-area";

export function ShellColumns({
  slots,
  panel,
  inDrawer = false,
}: {
  slots: ShellFrameSlots;
  panel: InlinePanel;
  inDrawer?: boolean;
}) {
  const { t } = useLinguiMacro();
  const { me } = useSession();
  const { viewer, space, active } = useShellState();
  const pinIsActive = useActivePinId() !== null;
  if (!viewer) return null;
  return (
    <>
      <Rail
        viewer={viewer}
        space={space}
        activeItem={active.rail}
        activeCurrent={railCurrentOf(active, panel, pinIsActive)}
        pendingReviews={me?.pending_reviews_count ?? 0}
        divisionPicker={slots.divisionPicker}
        divisionTile={slots.divisionTile}
        timer={slots.timer}
        account={slots.account}
      />
      {panel ? (
        <div
          id={inDrawer ? undefined : SHELL_PANEL_ID}
          className="flex w-64 min-w-0 flex-col border-s border-sidebar-border bg-sidebar pt-4 text-sidebar-foreground"
        >
          <nav
            aria-label={panel === "org" ? t`Organization` : t`Work`}
            className="flex min-h-0 flex-1 flex-col"
          >
            <ScrollArea className="flex-1" viewportProps={{ className: "px-3 pb-4" }}>
              {panel === "org" ? (
                <OrgPanel viewer={viewer} activeItem={active.orgPanel} />
              ) : (
                slots.workPanel
              )}
            </ScrollArea>
          </nav>
        </div>
      ) : null}
    </>
  );
}
