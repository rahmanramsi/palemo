import type { I18n } from "@lingui/core";

import { DEFAULT_DOCUMENT_FONT } from "@/features/knowledge/canvas/document-fonts";
import type { CanvasDocument } from "@/features/knowledge/canvas/editor-library";
import { MENU_ITEMS_LEFT_OUT } from "@/features/knowledge/canvas/editor-texts";

const SINGLE_LINE_ROW_MARGIN = 1.21;
const WORD_LINK_COLOR = "#0563C1";

export const SCROLLER_ID = "canvas-document-scroller";

export function defaultFontOf(document: CanvasDocument): string {
  const named = document.options["defaultFont"];
  return typeof named === "string" && named !== "" ? named : DEFAULT_DOCUMENT_FONT;
}

export function editorOptions({
  document,
  editing,
  scale,
  i18n,
}: {
  document: CanvasDocument;
  editing: boolean;
  scale: number;
  i18n: I18n;
}): Record<string, unknown> {
  return {
    ...document.options,
    defaultFont: defaultFontOf(document),
    mode: editing ? "edit" : "readonly",
    defaultHyperlinkColor: WORD_LINK_COLOR,
    highlightAlpha: 1,
    group: { opacity: 0, activeOpacity: 0 },
    defaultRowMargin: SINGLE_LINE_ROW_MARGIN,
    marginIndicatorDisabled: true,
    pageNumber: { disabled: true },
    table: { defaultTrMinHeight: 18, tdPadding: [0, 7, 0, 7] },
    contextMenuDisableKeys: MENU_ITEMS_LEFT_OUT,
    pageCanvasRelease: true,
    clipboardStorage: "memory",
    highlightHeight: "text",
    scrollContainerSelector: `#${SCROLLER_ID}`,
    scale,
    locale: i18n.locale,
  };
}

export function bandOptions(document: CanvasDocument, editing: boolean): Record<string, unknown> {
  const inactiveAlpha = editing ? 0.6 : 1;
  return {
    header: { ...(document.options["header"] as object | undefined), inactiveAlpha },
    footer: { ...(document.options["footer"] as object | undefined), inactiveAlpha },
  };
}
