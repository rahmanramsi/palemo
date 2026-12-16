import { useLingui } from "@lingui/react/macro";
import {
  ActivityIcon,
  BookmarkPlusIcon,
  DownloadIcon,
  FileDownIcon,
  HistoryIcon,
  InfoIcon,
  LinkIcon,
  MessageSquareIcon,
  Trash2Icon,
} from "lucide-react";

import type { DetailAction } from "@/shared/detail/detail-actions";

export type DocumentMenuHandlers = {
  info: () => void;
  link: () => void;
  comments: () => void;
  history: () => void;
  name: () => void;
  activity: () => void;
  docx: () => void;
  pdf: () => void;
  remove: () => void;
};

export function useDocumentMenuActions({
  editable,
  editing,
  canDownload,
  on,
}: {
  editable: boolean;
  editing: boolean;
  canDownload: boolean;
  on: DocumentMenuHandlers;
}): DetailAction[] {
  const { t } = useLingui();
  const actions: DetailAction[] = [
    { id: "info", label: t`Info`, icon: InfoIcon, onSelect: on.info },
  ];
  if (editable) {
    actions.push({ id: "link", label: t`Link to work`, icon: LinkIcon, onSelect: on.link });
  }
  actions.push(
    { id: "comments", label: t`Comments`, icon: MessageSquareIcon, onSelect: on.comments },
    { id: "history", label: t`Version history`, icon: HistoryIcon, onSelect: on.history },
  );
  if (editing) {
    actions.push({
      id: "name",
      label: t`Name version`,
      icon: BookmarkPlusIcon,
      onSelect: on.name,
    });
  }
  actions.push(
    { id: "activity", label: t`Activity`, icon: ActivityIcon, onSelect: on.activity },
    {
      id: "docx",
      label: t`Download DOCX`,
      icon: DownloadIcon,
      onSelect: on.docx,
      ...(canDownload ? {} : { disabledReason: t`Nothing saved yet` }),
    },
    { id: "pdf", label: t`Export PDF`, icon: FileDownIcon, onSelect: on.pdf },
  );
  if (editable) {
    actions.push({
      id: "delete",
      label: t`Delete document`,
      icon: Trash2Icon,
      destructive: true,
      onSelect: on.remove,
    });
  }
  return actions;
}
