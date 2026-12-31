import { useLingui } from "@lingui/react";
import { useEffect, useRef } from "react";

import type { CanvasEditorInstance } from "@/features/knowledge/canvas/editor-library";
import { pageCommands } from "@/features/knowledge/canvas/page/editor-commands";
import { DRAFT_WATERMARK } from "@/features/knowledge/labels";

const WATERMARK_SIZE_PX = 160;
const ALWAYS_LOADED_APP_FONT = "Inter Variable";

function showDraftWatermark(editor: CanvasEditorInstance, text: string | null) {
  const caret = { ...editor.command.getRange() };
  editor.command.executeUpdateOptions({
    watermark: { data: text ?? "", size: WATERMARK_SIZE_PX, font: ALWAYS_LOADED_APP_FONT },
  });
  if (caret.startIndex >= 0) pageCommands(editor).executeReplaceRange(caret);
}

export function useDraftWatermark(editor: CanvasEditorInstance | null, draft: boolean) {
  const { i18n } = useLingui();
  const text = i18n._(DRAFT_WATERMARK);
  const shownOn = useRef<CanvasEditorInstance | null>(null);
  useEffect(() => {
    if (!editor) return;
    if (draft) {
      shownOn.current = editor;
      showDraftWatermark(editor, text);
    } else if (shownOn.current === editor) {
      shownOn.current = null;
      showDraftWatermark(editor, null);
    }
  }, [editor, draft, text]);
}
