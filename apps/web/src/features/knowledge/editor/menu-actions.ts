import { useLingui } from "@lingui/react/macro";
import {
  ActivityIcon,
  BookmarkPlusIcon,
  DownloadIcon,
  FileDownIcon,
  FileUpIcon,
  HistoryIcon,
  InfoIcon,
  MessageSquareIcon,
  Trash2Icon,
} from "lucide-react";

import type { DetailAction } from "@/shared/detail/detail-actions";

export type DocumentMenuHandlers = {
  info: () => void;
  comments: () => void;
  history: () => void;
  name: () => void;
  activity: () => void;
  docx: () => void;
  original?: (() => void) | undefined;
  importWord?: (() => void) | undefined;
  remove: () => void;
};

export function useDocumentMenuActions({
  editable,
  editing,
  canDownload,
  pin,
  on,
}: {
  editable: boolean;
  editing: boolean;
  canDownload: boolean;
  pin: DetailAction | null;
  on: DocumentMenuHandlers;
}): DetailAction[] {
  const { t } = useLingui();
  const actions: DetailAction[] = [
    { id: "info", label: t`Open info`, icon: InfoIcon, onSelect: on.info },
    { id: "comments", label: t`Open comments`, icon: MessageSquareIcon, onSelect: on.comments },
    { id: "history", label: t`Open version history`, icon: HistoryIcon, onSelect: on.history },
  ];
  if (editing) {
    actions.push({
      id: "name",
      label: t`Name version`,
      icon: BookmarkPlusIcon,
      onSelect: on.name,
    });
    if (on.importWord) {
      actions.push({
        id: "import",
        label: t`Import Word file`,
        icon: FileUpIcon,
        onSelect: on.importWord,
      });
    }
  }
  actions.push(
    { id: "activity", label: t`Open activity`, icon: ActivityIcon, onSelect: on.activity },
    {
      id: "docx",
      label: t`Download DOCX`,
      icon: DownloadIcon,
      onSelect: on.docx,
      ...(canDownload ? {} : { disabledReason: t`Nothing saved yet` }),
    },
  );
  if (on.original) {
    actions.push({
      id: "original",
      label: t`Download original file`,
      icon: FileDownIcon,
      onSelect: on.original,
    });
  }
  if (pin) actions.push(pin);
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
