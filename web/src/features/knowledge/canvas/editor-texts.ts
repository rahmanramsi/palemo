import { msg } from "@lingui/core/macro";
import type { I18n } from "@lingui/core";

export function editorTexts(i18n: I18n): object {
  return {
    contextmenu: {
      global: {
        cut: i18n._(msg`Cut`),
        copy: i18n._(msg`Copy`),
        paste: i18n._(msg`Paste`),
        selectAll: i18n._(msg`Select all`),
      },
      hyperlink: {
        delete: i18n._(msg`Delete link and text`),
        cancel: i18n._(msg`Remove link`),
      },
      image: {
        textWrap: i18n._(msg`Text wrap`),
        textWrapType: {
          embed: i18n._(msg`In line with text`),
          upDown: i18n._(msg`Top and bottom`),
          surround: i18n._(msg`Square`),
          floatTop: i18n._(msg`In front of text`),
          floatBottom: i18n._(msg`Behind text`),
        },
      },
      table: {
        insertRowCol: i18n._(msg`Insert row or column`),
        insertTopRow: i18n._(msg`Insert row above`),
        insertBottomRow: i18n._(msg`Insert row below`),
        insertLeftCol: i18n._(msg`Insert column left`),
        insertRightCol: i18n._(msg`Insert column right`),
        deleteRowCol: i18n._(msg`Delete row or column`),
        deleteRow: i18n._(msg`Delete row`),
        deleteCol: i18n._(msg`Delete column`),
        deleteTable: i18n._(msg`Delete table`),
        mergeCell: i18n._(msg`Merge cells`),
        mergeCancelCell: i18n._(msg`Split merged cell`),
        verticalAlign: i18n._(msg`Vertical alignment`),
        verticalAlignTop: i18n._(msg`Top`),
        verticalAlignMiddle: i18n._(msg`Middle`),
        verticalAlignBottom: i18n._(msg`Bottom`),
      },
    },
    frame: { header: i18n._(msg`Header`), footer: i18n._(msg`Footer`) },
    pageBreak: { displayName: i18n._(msg`Page break`) },
    zone: {
      headerTip: i18n._(msg`Double-click to edit the header`),
      footerTip: i18n._(msg`Double-click to edit the footer`),
    },
  };
}

export const MENU_ITEMS_LEFT_OUT = [
  "globalPrint",
  "hyperlinkEdit",
  "imageChange",
  "imageSaveAs",
  "border",
  "tableBorderTd",
  "tableAutoFitColWidth",
  "tableAutoFitRowHeight",
];
