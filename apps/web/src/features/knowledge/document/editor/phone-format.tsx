import { useLingui } from "@lingui/react/macro";
import type { ChainedCommands, Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
  BoldIcon,
  ItalicIcon,
  ListIcon,
  ListIndentDecreaseIcon,
  ListIndentIncreaseIcon,
  ListOrderedIcon,
  StrikethroughIcon,
  TextAlignCenterIcon,
  TextAlignEndIcon,
  TextAlignJustifyIcon,
  TextAlignStartIcon,
  UnderlineIcon,
  type LucideIcon,
} from "lucide-react";

import { HighlightTool, TextColorTool } from "@/features/knowledge/document/editor/color-tool";
import {
  layoutOf,
  setAlignment,
  type Alignment,
  type Formatting,
} from "@/features/knowledge/document/editor/formatting";
import { StyleTool } from "@/features/knowledge/document/editor/toolbar-menus";
import { ToolButton } from "@/features/knowledge/document/editor/toolbar-tool";

type Tool = {
  label: string;
  icon: LucideIcon;
  isOn?: boolean;
  isOff?: boolean;
  press: () => void;
};

const drawn = ({ label, icon, isOn, isOff = false, press }: Tool) => (
  <ToolButton
    key={label}
    icon={icon}
    aria-label={label}
    isPressed={isOn}
    disabled={isOff}
    onClick={press}
  />
);

export function FormatPanel({ editor, formatting }: { editor: Editor; formatting: Formatting }) {
  const { t } = useLingui();
  const layout = useEditorState({ editor, selector: ({ editor: now }) => layoutOf(now) });
  const { isPlain } = formatting;
  const run = (change: (chain: ChainedCommands) => ChainedCommands) => () =>
    void change(editor.chain().focus()).run();
  const align = (label: string, icon: LucideIcon, alignment: Alignment): Tool => ({
    label,
    icon,
    isOn: !isPlain && layout.alignment === alignment,
    isOff: isPlain,
    press: () => setAlignment(editor, alignment),
  });
  const marks: Tool[] = [
    {
      label: t`Bold`,
      icon: BoldIcon,
      isOn: formatting.bold,
      isOff: isPlain,
      press: run((c) => c.toggleBold()),
    },
    {
      label: t`Italic`,
      icon: ItalicIcon,
      isOn: formatting.italic,
      isOff: isPlain,
      press: run((c) => c.toggleItalic()),
    },
    {
      label: t`Underline`,
      icon: UnderlineIcon,
      isOn: formatting.underline,
      isOff: isPlain,
      press: run((c) => c.toggleUnderline()),
    },
    {
      label: t`Strikethrough`,
      icon: StrikethroughIcon,
      isOn: formatting.strike,
      isOff: isPlain,
      press: run((c) => c.toggleStrike()),
    },
  ];
  const lines: Tool[] = [
    align(t`Align left`, TextAlignStartIcon, null),
    align(t`Align center`, TextAlignCenterIcon, "center"),
    align(t`Align right`, TextAlignEndIcon, "right"),
    align(t`Justify`, TextAlignJustifyIcon, "justify"),
    {
      label: t`Bulleted list`,
      icon: ListIcon,
      isOn: formatting.bulletList,
      press: run((c) => c.toggleBulletList()),
    },
    {
      label: t`Numbered list`,
      icon: ListOrderedIcon,
      isOn: formatting.orderedList,
      press: run((c) => c.toggleOrderedList()),
    },
    {
      label: t`Decrease indent`,
      icon: ListIndentDecreaseIcon,
      isOff: !layout.canOutdent,
      press: run((c) => c.liftListItem("listItem")),
    },
    {
      label: t`Increase indent`,
      icon: ListIndentIncreaseIcon,
      isOff: !layout.canIndent,
      press: run((c) => c.sinkListItem("listItem")),
    },
  ];
  return (
    <div className="flex flex-col gap-1">
      <StyleTool editor={editor} formatting={formatting} className="w-40" />
      <div className="flex flex-wrap">
        {marks.map(drawn)}
        <TextColorTool editor={editor} color={layout.color} isDisabled={isPlain} />
        <HighlightTool editor={editor} color={formatting.highlight} isDisabled={isPlain} />
      </div>
      <div className="flex flex-wrap">{lines.map(drawn)}</div>
    </div>
  );
}
