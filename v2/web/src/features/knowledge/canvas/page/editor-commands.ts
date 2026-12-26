import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";

type PageCommands = {
  executeLocationGroup: (groupId: string) => void;
  executeReplaceRange: (range: ReturnType<CanvasEditorInstance["command"]["getRange"]>) => void;
  getPositionContextByEvent: (event: MouseEvent) => {
    element: { type?: string; url?: string; groupIds?: string[] } | null;
  } | null;
};

export function pageCommands(editor: CanvasEditorInstance): PageCommands {
  return editor.command as unknown as PageCommands;
}
