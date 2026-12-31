import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { FilePenIcon, FilesIcon, InboxIcon, type LucideIcon } from "lucide-react";

import { useActivePinId } from "@/app/shell/pins-section/active-pin";
import { ShellLink } from "@/app/shell/shell-link";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useKnowledgeAccess } from "@/features/knowledge/access";

const filterKeys = ["kind", "status", "comments", "source"] as const;
type MenuSearch = Partial<Record<(typeof filterKeys)[number], string>>;

export function isOpenFilter(shown: Readonly<Record<string, unknown>>, wanted: MenuSearch) {
  return filterKeys.every((key) => shown[key] === wanted[key]);
}

function FilterEntry({
  label,
  icon: Icon,
  search,
}: {
  label: string;
  icon: LucideIcon;
  search: MenuSearch;
}) {
  const pinIsActive = useActivePinId() !== null;
  const shown = useLocation({
    select: (location) =>
      location.pathname === "/knowledge" &&
      isOpenFilter(location.search as Record<string, unknown>, search),
  });
  const active = shown && !pinIsActive;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        render={
          <ShellLink
            link={{ to: "/knowledge", search: search as never }}
            current={active ? "page" : null}
          />
        }
      >
        <Icon aria-hidden="true" />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function KnowledgeMenu() {
  const { t } = useLingui();
  const { canWrite } = useKnowledgeAccess();
  return (
    <SidebarGroup>
      <SidebarMenu>
        <FilterEntry label={t`All documents`} icon={FilesIcon} search={{}} />
        <FilterEntry label={t`Shared with me`} icon={InboxIcon} search={{ source: "shared" }} />
        {canWrite ? (
          <FilterEntry label={t`My drafts`} icon={FilePenIcon} search={{ status: "draft" }} />
        ) : null}
      </SidebarMenu>
    </SidebarGroup>
  );
}
