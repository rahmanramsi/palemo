import type { I18n } from "@lingui/core";

import type {
  CanvasDocument,
  CanvasEditorInstance,
  CanvasElement,
} from "@/features/knowledge/canvas/editor-library";
import { templateHeadings, type DocumentTemplate } from "@/features/knowledge/editor/templates";

const EDITOR_VERSION = "1.3.6";
const FONT = "Calibri";
const BODY_SIZE = 14.667;
const HEADING_SIZE = 21.333;
const LINE = 1.377;
const A4 = { width: 794, height: 1123, paperDirection: "vertical" };
const MARGIN = 96;
const BAND_DISTANCE = 47;

function emptyParagraph(): CanvasElement {
  return { value: "\n", font: FONT, size: BODY_SIZE, rowMargin: LINE, spaceAfter: 1.333 };
}

function heading(text: string, first: boolean): CanvasElement {
  const style = {
    font: FONT,
    size: HEADING_SIZE,
    rowMargin: LINE,
    spaceBefore: first ? 2 : 0.667,
    spaceAfter: 0.667,
    keepWithNext: true,
  };
  const content = [{ value: text, bold: true, ...style }];
  return {
    type: "title",
    value: "",
    level: "second",
    valueList: first ? content : [{ value: "\n", bold: false, ...style }, ...content],
  };
}

export function templateContent(i18n: I18n, template: DocumentTemplate): CanvasDocument {
  const main = templateHeadings(i18n, template).flatMap((text, i) => [
    heading(text, i === 0),
    emptyParagraph(),
  ]);
  return {
    version: EDITOR_VERSION,
    data: {
      main: main.length > 0 ? main : [{ value: "", font: FONT, size: BODY_SIZE, rowMargin: 1.281 }],
    },
    options: {
      ...A4,
      margins: [MARGIN, MARGIN, MARGIN, MARGIN],
      defaultFont: FONT,
      defaultSize: BODY_SIZE,
      header: { top: BAND_DISTANCE },
      footer: { bottom: BAND_DISTANCE },
    },
  };
}

export function firstParagraphAfterHeading(editor: CanvasEditorInstance): number | null {
  const elements = editor.draw.getOriginalElementList();
  if (!elements.some((element) => element["titleId"])) return null;
  const heading = elements.findIndex((element) => element["titleId"]);
  const start = elements.findIndex((element, i) => i > heading && !element["titleId"]);
  return start < 0 ? null : start;
}
