import type { Editor } from "@tiptap/core";
import type { ReactNode, Ref } from "react";

import {
  BlockTools,
  DocumentEditor,
  SelectionBubble,
  SlashMenu,
} from "@/features/knowledge/document/editor";
import type {
  DocumentEditorHandle,
  DocumentEditorProps,
} from "@/features/knowledge/document/editor/types";
import { cn } from "@/shared/lib/utils";

export function DocumentPageText({
  handle,
  editor,
  phone,
  editable,
  starters,
  margin,
  onComment,
  onCreateTask,
  ...editorProps
}: Omit<DocumentEditorProps, "ref" | "className"> & {
  handle: Ref<DocumentEditorHandle>;
  editor: Editor | null;
  phone: boolean;
  starters: ReactNode;
  margin: ReactNode;
  onComment: (() => void) | undefined;
  onCreateTask: (text: string) => void;
}) {
  return (
    <div className="relative flex flex-1 flex-col">
      <DocumentEditor
        {...editorProps}
        ref={handle}
        editable={editable}
        className={cn("flex-1", phone && "min-h-full")}
      />
      {editor && editable ? (
        <>
          {phone ? null : <BlockTools editor={editor} />}
          <SlashMenu editor={editor} />
        </>
      ) : null}
      {editor && (editable || onComment) ? (
        <SelectionBubble
          editor={editor}
          onComment={onComment}
          onCreateTask={editable ? onCreateTask : undefined}
        />
      ) : null}
      {starters}
      {margin}
    </div>
  );
}
