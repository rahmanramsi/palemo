import type { Editor, JSONContent } from "@tiptap/core";
import type { Ref } from "react";

export type StoredDocument = { schema: 1; doc: JSONContent };

export type AddedPicture = { name: string; width?: number; height?: number };

export type DocumentEditorHandle = {
  editor: Editor | null;
  stored: () => StoredDocument;
  text: () => string;
  applyRemote: (next: StoredDocument) => void;
  setContent: (next: StoredDocument) => void;
  focus: (at?: "start" | "end" | "caret") => void;
};

export type DocumentEditorProps = {
  ref?: Ref<DocumentEditorHandle>;
  documentId: string;
  content: StoredDocument;
  editable: boolean;
  mediaBase: string;
  label: string;
  autoFocus?: "start" | "end" | null;
  uploadPicture?: (file: File) => Promise<AddedPicture>;
  onChange?: () => void;
  onReady?: (editor: Editor) => void;
  onOpenLink?: (href: string) => void;
  onLeaveUp?: () => void;
  className?: string;
};

export type Heading = { pos: number; level: number; text: string };
