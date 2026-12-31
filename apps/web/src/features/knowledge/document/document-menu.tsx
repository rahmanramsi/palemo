import { useLingui } from "@lingui/react/macro";
import {
  ActivityIcon,
  DownloadIcon,
  FileDownIcon,
  FileInputIcon,
  HistoryIcon,
  InfoIcon,
  ListIcon,
  LockKeyholeIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  TagIcon,
  Trash2Icon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode, Ref } from "react";

import type { KnowledgeDetail } from "@/api/generated/model/knowledgeDetail";
import { usePinDetailAction } from "@/app/shell/pins-section/pin-menu";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { hasDocument } from "@/features/knowledge/document";
import type { DialogName } from "@/features/knowledge/document/document-dialogs";
import type { PanelName } from "@/features/knowledge/document/panels/side-panel";

function Item({
  icon: Icon,
  onClick,
  disabled = false,
  destructive = false,
  children,
}: {
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      variant={destructive ? "destructive" : "default"}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
      {children}
    </DropdownMenuItem>
  );
}

export function DocumentMenu({
  ref,
  item,
  phone,
  editing,
  hasOutline,
  openComments,
  wide,
  onWide,
  onPanel,
  onDialog,
  onImport,
  onDownload,
  onDownloadOriginal,
  onDownloadText,
}: {
  ref: Ref<HTMLButtonElement>;
  item: KnowledgeDetail;
  phone: boolean;
  editing: boolean;
  hasOutline: boolean;
  openComments: number;
  wide: boolean;
  onWide: (wide: boolean) => void;
  onPanel: (panel: PanelName) => void;
  onDialog: (dialog: DialogName) => void;
  onImport: () => void;
  onDownload: () => void;
  onDownloadOriginal: (() => void) | undefined;
  onDownloadText: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const pin = usePinDetailAction({
    itemType: "knowledge",
    itemId: item.id,
    divisionId: item.division_id,
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            ref={ref}
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t`More actions`}
            className="shrink-0 pointer-coarse:size-11"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {phone && hasOutline ? (
          <Item icon={ListIcon} onClick={() => onPanel("contents")}>{t`Contents`}</Item>
        ) : null}
        {phone ? null : (
          <DropdownMenuCheckboxItem checked={wide} onCheckedChange={onWide}>
            {t`Wide view`}
          </DropdownMenuCheckboxItem>
        )}
        {pin ? (
          <Item icon={pin.icon} onClick={() => pin.onSelect?.()}>
            {pin.label}
          </Item>
        ) : null}
        <Item icon={InfoIcon} onClick={() => onPanel("info")}>{t`Info`}</Item>
        {phone && item.can_edit ? (
          <Item
            icon={item.status === "draft" ? LockKeyholeIcon : UsersIcon}
            onClick={() => onDialog("share")}
          >
            {item.status === "draft" ? t`Publish` : t`Share`}
          </Item>
        ) : null}
        <Item icon={MessageSquareIcon} onClick={() => onPanel("comments")}>
          {t`Comments`}
          {openComments > 0 ? (
            <span className="ms-auto text-xs text-muted-foreground tabular-nums">
              {openComments}
            </span>
          ) : null}
        </Item>
        <Item icon={HistoryIcon} onClick={() => onPanel("history")}>{t`Version history`}</Item>
        {editing && hasDocument(item) ? (
          <Item icon={TagIcon} onClick={() => onDialog("name")}>{t`Name version`}</Item>
        ) : null}
        <Item icon={ActivityIcon} onClick={() => onPanel("activity")}>{t`Activity`}</Item>
        <DropdownMenuSeparator />
        {editing ? (
          <Item icon={FileInputIcon} onClick={onImport}>{t`Import Word file`}</Item>
        ) : null}
        {onDownloadText ? (
          <Item icon={DownloadIcon} onClick={onDownloadText}>{t`Download unsaved text`}</Item>
        ) : null}
        <Item
          icon={FileDownIcon}
          disabled={!hasDocument(item)}
          onClick={onDownload}
        >{t`Download DOCX`}</Item>
        {onDownloadOriginal ? (
          <Item icon={FileDownIcon} onClick={onDownloadOriginal}>{t`Download original file`}</Item>
        ) : null}
        {item.can_edit ? (
          <>
            <DropdownMenuSeparator />
            <Item icon={Trash2Icon} destructive onClick={() => onDialog("delete")}>
              {t`Delete document`}
            </Item>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
