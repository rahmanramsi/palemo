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

export type EditorMenuHandlers = {
  details: () => void;
  link: () => void;
  comments: () => void;
  history: () => void;
  name: () => void;
  docx: () => void;
  pdf: () => void;
  remove: () => void;
};

export function useEditorMenuActions({
  canDownload,
  on,
}: {
  canDownload: boolean;
  on: EditorMenuHandlers;
}): DetailAction[] {
  const { t } = useLingui();
  return [
    { id: "details", label: t`Details`, icon: InfoIcon, onSelect: on.details },
    { id: "link", label: t`Link to work`, icon: LinkIcon, onSelect: on.link },
    { id: "comments", label: t`Comments`, icon: MessageSquareIcon, onSelect: on.comments },
    { id: "history", label: t`Version history`, icon: HistoryIcon, onSelect: on.history },
    { id: "name", label: t`Name version`, icon: BookmarkPlusIcon, onSelect: on.name },
    {
      id: "docx",
      label: t`Download DOCX`,
      icon: DownloadIcon,
      onSelect: on.docx,
      ...(canDownload ? {} : { disabledReason: t`Nothing saved yet` }),
    },
    { id: "pdf", label: t`Export PDF`, icon: FileDownIcon, onSelect: on.pdf },
    {
      id: "delete",
      label: t`Delete document`,
      icon: Trash2Icon,
      destructive: true,
      onSelect: on.remove,
    },
  ];
}

export type ReadMenuHandlers = {
  docx: (() => void) | null;
  pdf: () => void;
  history: () => void;
  link: () => void;
  comments: () => void;
  activity: () => void;
  remove: () => void;
};

export function useReadMenuActions({
  editable,
  on,
}: {
  editable: boolean;
  on: ReadMenuHandlers;
}): DetailAction[] {
  const { t } = useLingui();
  const actions: DetailAction[] = [];
  if (on.docx)
    actions.push({ id: "docx", label: t`Download DOCX`, icon: DownloadIcon, onSelect: on.docx });
  actions.push({ id: "pdf", label: t`Export PDF`, icon: FileDownIcon, onSelect: on.pdf });
  actions.push({
    id: "history",
    label: t`Version history`,
    icon: HistoryIcon,
    onSelect: on.history,
  });
  if (editable)
    actions.push({ id: "link", label: t`Link to work`, icon: LinkIcon, onSelect: on.link });
  actions.push({
    id: "comments",
    label: t`Comments`,
    icon: MessageSquareIcon,
    onSelect: on.comments,
  });
  actions.push({ id: "activity", label: t`Activity`, icon: ActivityIcon, onSelect: on.activity });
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
