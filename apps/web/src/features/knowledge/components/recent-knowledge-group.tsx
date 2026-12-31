import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { FileTextIcon } from "lucide-react";
import { useState } from "react";

import { GroupHeading } from "@/app/shell/group-heading";
import { useActivePinId } from "@/app/shell/pins-section/active-pin";
import { openDocumentIdOf } from "@/app/shell/pins-section/model";
import { usePins } from "@/app/shell/pins-section/queries";
import {
  setWorkSectionCollapsed,
  useWorkSectionCollapsed,
  type WorkSectionScope,
} from "@/app/shell/section-storage";
import { ShellLink } from "@/app/shell/shell-link";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useRecentKnowledge } from "@/features/knowledge/queries";
import { shownRecents } from "@/features/knowledge/recents";

export function RecentKnowledgeGroup({ scope }: { scope: WorkSectionScope }) {
  const { t } = useLingui();
  const title = t`Recently opened`;
  const recents = useRecentKnowledge();
  const pins = usePins(scope.divisionId);
  const collapsed = useWorkSectionCollapsed(scope, "recents");
  const pinIsActive = useActivePinId() !== null;
  const openId = useLocation({ select: (location) => openDocumentIdOf(location.pathname) });
  const [order, setOrder] = useState("");
  const pinned = new Set(
    pins.data?.flatMap((pin) => (pin.knowledge ? [pin.knowledge.id.toLowerCase()] : [])) ?? [],
  );
  const items = shownRecents(recents.data?.items ?? [], pinned, order ? order.split(",") : []);
  const shownOrder = items.map((item) => item.id).join(",");
  if (shownOrder !== order) setOrder(shownOrder);
  if (items.length === 0) return null;
  return (
    <Collapsible
      open={!collapsed}
      onOpenChange={(open) => setWorkSectionCollapsed(scope, "recents", !open)}
      render={<SidebarGroup role="group" aria-label={title} />}
    >
      <GroupHeading title={title} open={!collapsed} />
      <CollapsibleContent>
        <SidebarMenu>
          {items.map((item) => {
            const active = !pinIsActive && item.id.toLowerCase() === openId;
            return (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton
                  isActive={active}
                  title={item.title}
                  render={
                    <ShellLink
                      link={{ to: "/knowledge/$id", params: { id: item.id } }}
                      current={active ? "page" : null}
                    />
                  }
                >
                  <FileTextIcon aria-hidden="true" />
                  <span dir="auto">{item.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </CollapsibleContent>
    </Collapsible>
  );
}
