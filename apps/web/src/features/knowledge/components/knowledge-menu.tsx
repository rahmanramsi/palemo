import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import {
  BookmarkIcon,
  BookOpenIcon,
  ClipboardListIcon,
  FilePenIcon,
  FilesIcon,
  InboxIcon,
  MessageSquareIcon,
  StickyNoteIcon,
  type LucideIcon,
} from "lucide-react";

import type { KnowledgeKind } from "@/api/generated/model/knowledgeKind";
import { useActivePinId } from "@/app/shell/pins-section/active-pin";
import { ShellLink } from "@/app/shell/shell-link";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useKnowledgeAccess } from "@/features/knowledge/access";
import { knowledgeKindLabels, knowledgeKindOptions } from "@/features/knowledge/labels";

const filterKeys = ["kind", "status", "comments", "source"] as const;
type MenuSearch = Partial<Record<(typeof filterKeys)[number], string>>;

const kindIcons: Record<KnowledgeKind, LucideIcon> = {
  sop: ClipboardListIcon,
  guide: BookOpenIcon,
  reference: BookmarkIcon,
  note: StickyNoteIcon,
};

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
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const { canWrite, homeDivisionId } = useKnowledgeAccess();
  return (
    <>
      <SidebarGroup>
        <SidebarMenu>
          <FilterEntry label={t`All documents`} icon={FilesIcon} search={{}} />
          <FilterEntry label={t`Shared with me`} icon={InboxIcon} search={{ source: "shared" }} />
          {canWrite ? (
            <>
              <FilterEntry label={t`My drafts`} icon={FilePenIcon} search={{ status: "draft" }} />
              <FilterEntry
                label={t`Has open comments`}
                icon={MessageSquareIcon}
                search={{ comments: "open" }}
              />
            </>
          ) : null}
        </SidebarMenu>
      </SidebarGroup>
      {homeDivisionId ? (
        <SidebarGroup role="group" aria-label={t`Kind`}>
          <SidebarGroupLabel>{t`Kind`}</SidebarGroupLabel>
          <SidebarMenu>
            {knowledgeKindOptions.map((kind) => (
              <FilterEntry
                key={kind}
                label={i18n._(knowledgeKindLabels[kind])}
                icon={kindIcons[kind]}
                search={{ kind }}
              />
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ) : null}
    </>
  );
}
