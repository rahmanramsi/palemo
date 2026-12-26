import { useLingui } from "@lingui/react/macro";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BaselineIcon,
  BoldIcon,
  HighlighterIcon,
  IndentDecreaseIcon,
  IndentIncreaseIcon,
  ItalicIcon,
  ListChevronsUpDownIcon,
  ListIcon,
  ListOrderedIcon,
  Redo2Icon,
  StrikethroughIcon,
  UnderlineIcon,
  Undo2Icon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { SwatchGrid } from "@/features/knowledge/canvas/choice-grid";
import { DEFAULT_DOCUMENT_FONT, DOCUMENT_FONTS } from "@/features/knowledge/canvas/document-fonts";
import { pointsOf, PX_PER_PT } from "@/features/knowledge/canvas/document-model";
import {
  documentStyles,
  HEADING_LEVELS,
  type DocumentStyles,
  type StyleId,
} from "@/features/knowledge/canvas/document-styles";
import { applyStyle } from "@/features/knowledge/canvas/editor-actions";
import type { Alignment } from "@/features/knowledge/canvas/editor-library";
import { useEditorTools, useEditorValue } from "@/features/knowledge/canvas/editor-state";
import {
  LINE_SPACINGS,
  lineSpacingOf,
  rowMarginFor,
} from "@/features/knowledge/canvas/line-spacing";
import { appleKeyboard, redoKeys } from "@/features/knowledge/canvas/shortcuts";
import {
  partOfEditor,
  ToolButton,
  ToolPanel,
  ToolSelect,
  type ToolUnit,
} from "@/features/knowledge/canvas/toolbar";

const SIZES_PT = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
const LARGEST_PREVIEW_PX = 22;
const SMALLEST_PREVIEW_PX = 14;

function History() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const undo = useEditorValue((state) => state.undo);
  const redo = useEditorValue((state) => state.redo);
  return (
    <>
      <ToolButton
        id="undo"
        label={t`Undo`}
        icon={Undo2Icon}
        shortcut="Mod+Z"
        unavailable={!undo}
        onClick={() => run(({ command }) => command.executeUndo())}
      />
      <ToolButton
        id="redo"
        label={t`Redo`}
        icon={Redo2Icon}
        shortcut={redoKeys()}
        unavailable={!redo}
        onClick={() => run(({ command }) => command.executeRedo())}
      />
    </>
  );
}

function StyleSelect() {
  const { t } = useLingui();
  const { run, editor, textInput, store } = useEditorTools();
  const level = useEditorValue((state) => state.level);
  const [styles, setStyles] = useState<DocumentStyles | null>(null);
  const items: { value: StyleId; label: string }[] = [
    { value: "body", label: t`Normal text` },
    ...HEADING_LEVELS.map((value, index) => {
      const number = index + 1;
      return { value, label: t`Heading ${number}` };
    }),
  ];
  const read = () => {
    const options = editor.command.getOptions() as unknown as {
      defaultFont: string;
      defaultSize: number;
    };
    const defaults = { font: options.defaultFont, size: options.defaultSize };
    return documentStyles(editor.command.getElementList(), defaults);
  };
  return (
    <Select<StyleId>
      items={items}
      value={(level ?? "body") as StyleId}
      onOpenChange={(open) => {
        if (open) setStyles(read());
      }}
      onValueChange={(next) => {
        if (!next) return;
        const look = (styles ?? read())[next];
        const heading = next === "body" ? null : next;
        run((target) => applyStyle(target, { ...look, heading }));
        store.set({ level: heading });
      }}
    >
      <ToolSelect id="style" label={t`Style`} className="w-32" />
      <SelectContent
        {...partOfEditor}
        finalFocus={textInput}
        alignItemWithTrigger={false}
        align="start"
        className="w-auto min-w-52"
      >
        {items.map((item) => {
          const look = styles?.[item.value];
          const size = Math.max(SMALLEST_PREVIEW_PX, Math.min(LARGEST_PREVIEW_PX, look?.size ?? 0));
          return (
            <SelectItem key={item.value} value={item.value} className="min-h-9">
              <span
                className="leading-tight"
                style={{
                  fontFamily: look ? `"${look.font}"` : undefined,
                  fontSize: size,
                  fontWeight: look?.bold ? 700 : 400,
                  fontStyle: look?.italic ? "italic" : undefined,
                }}
              >
                {item.label}
              </span>
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function fontName(family: string): string {
  return family === DEFAULT_DOCUMENT_FONT ? "DM Sans" : family;
}

function FontSelect() {
  const { t } = useLingui();
  const { chooseFont, textInput } = useEditorTools();
  const font = useEditorValue((state) => state.font);
  const fonts = DOCUMENT_FONTS.includes(font) ? DOCUMENT_FONTS : [font, ...DOCUMENT_FONTS];
  const items = fonts.map((value) => ({ value, label: fontName(value) }));
  return (
    <Select
      items={items}
      value={font}
      onValueChange={(next) => {
        if (next) chooseFont(next);
      }}
    >
      <ToolSelect id="font" label={t`Font`} className="w-40 max-lg:w-32" />
      <SelectContent
        {...partOfEditor}
        finalFocus={textInput}
        alignItemWithTrigger={false}
        align="start"
      >
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SizeSelect() {
  const { t, i18n } = useLingui();
  const { run, textInput } = useEditorTools();
  const current = pointsOf(useEditorValue((state) => state.size));
  const sizes = SIZES_PT.includes(current)
    ? SIZES_PT
    : [...SIZES_PT, current].sort((a, b) => a - b);
  const items = sizes.map((value) => ({ value, label: i18n.number(value) }));
  return (
    <Select
      items={items}
      value={current}
      onValueChange={(next) => {
        if (next !== null) run(({ command }) => command.executeSize(next * PX_PER_PT));
      }}
    >
      <ToolSelect id="size" label={t`Font size`} className="w-16 tabular-nums" />
      <SelectContent
        {...partOfEditor}
        finalFocus={textInput}
        alignItemWithTrigger={false}
        align="start"
        className="min-w-20 tabular-nums"
      >
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Emphasis() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const bold = useEditorValue((state) => state.bold);
  const italic = useEditorValue((state) => state.italic);
  const underline = useEditorValue((state) => state.underline);
  return (
    <>
      <ToolButton
        id="bold"
        label={t`Bold`}
        icon={BoldIcon}
        shortcut="Mod+B"
        pressed={bold}
        onClick={() => run(({ command }) => command.executeBold())}
      />
      <ToolButton
        id="italic"
        label={t`Italic`}
        icon={ItalicIcon}
        shortcut="Mod+I"
        pressed={italic}
        onClick={() => run(({ command }) => command.executeItalic())}
      />
      <ToolButton
        id="underline"
        label={t`Underline`}
        icon={UnderlineIcon}
        shortcut="Mod+U"
        pressed={underline}
        onClick={() => run(({ command }) => command.executeUnderline())}
      />
    </>
  );
}

function Strikethrough() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const pressed = useEditorValue((state) => state.strikeout);
  return (
    <ToolButton
      id="strikethrough"
      label={t`Strikethrough`}
      icon={StrikethroughIcon}
      shortcut="Ctrl+Shift+X"
      pressed={pressed}
      onClick={() => run(({ command }) => command.executeStrikeout())}
    />
  );
}

function TextColor() {
  const { t } = useLingui();
  const { run, textInput } = useEditorTools();
  const [open, setOpen] = useState(false);
  const color = useEditorValue((state) => state.color);
  const swatches = [
    { color: "#000000", name: t`Black` },
    { color: "#595959", name: t`Grey` },
    { color: "#C00000", name: t`Red` },
    { color: "#C55A11", name: t`Orange` },
    { color: "#7F6000", name: t`Olive` },
    { color: "#1E7B4F", name: t`Green` },
    { color: "#1F7A8C", name: t`Teal` },
    { color: "#0563C1", name: t`Blue` },
    { color: "#1F3864", name: t`Navy` },
    { color: "#5B2C83", name: t`Purple` },
    { color: "#B0307A", name: t`Pink` },
    { color: "#FFFFFF", name: t`White` },
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ToolButton
        id="color"
        label={t`Text colour`}
        icon={BaselineIcon}
        mark={color ?? "#000000"}
        trigger={(button) => <PopoverTrigger render={button} />}
      />
      <ToolPanel className="w-auto p-1.5">
        <SwatchGrid
          label={t`Text colour`}
          none={t`Automatic`}
          swatches={swatches}
          value={color}
          onChoose={(next) => {
            run(({ command }) => command.executeColor(next));
            setOpen(false);
          }}
        />
      </ToolPanel>
    </Popover>
  );
}

function Highlight() {
  const { t } = useLingui();
  const { run, textInput } = useEditorTools();
  const [open, setOpen] = useState(false);
  const highlight = useEditorValue((state) => state.highlight);
  const swatches = [
    { color: "#FFFF00", name: t`Yellow` },
    { color: "#00FF00", name: t`Green` },
    { color: "#00FFFF", name: t`Turquoise` },
    { color: "#FF00FF", name: t`Pink` },
    { color: "#FFC000", name: t`Orange` },
    { color: "#D9D9D9", name: t`Grey` },
  ];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ToolButton
        id="highlight"
        label={t`Highlight`}
        icon={HighlighterIcon}
        mark={highlight}
        trigger={(button) => <PopoverTrigger render={button} />}
      />
      <ToolPanel className="w-auto p-1.5">
        <SwatchGrid
          label={t`Highlight`}
          none={t`No highlight`}
          swatches={swatches}
          value={highlight}
          onChoose={(next) => {
            run(({ command }) => command.executeHighlight(next));
            setOpen(false);
          }}
        />
      </ToolPanel>
    </Popover>
  );
}

function Alignments() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const current = useEditorValue((state) => state.rowFlex) ?? "left";
  const choices: { value: Alignment; label: string; icon: LucideIcon; shortcut: string }[] = [
    { value: "left", label: t`Align left`, icon: AlignLeftIcon, shortcut: "Mod+L" },
    { value: "center", label: t`Align center`, icon: AlignCenterIcon, shortcut: "Mod+E" },
    { value: "right", label: t`Align right`, icon: AlignRightIcon, shortcut: "Mod+R" },
    { value: "alignment", label: t`Justify`, icon: AlignJustifyIcon, shortcut: "Mod+J" },
  ];
  return choices.map(({ value, ...choice }) => (
    <ToolButton
      key={value}
      id={`align-${value}`}
      {...choice}
      pressed={current === value || (value === "alignment" && current === "justify")}
      onClick={() => run(({ command }) => command.executeRowFlex(value))}
    />
  ));
}

function Lists() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const list = useEditorValue((state) => state.listType);
  return (
    <>
      <ToolButton
        id="bullets"
        label={t`Bulleted list`}
        icon={ListIcon}
        shortcut="Mod+Shift+I"
        pressed={list === "ul"}
        onClick={() =>
          run(({ command }) => command.executeList(list === "ul" ? null : "ul", "disc"))
        }
      />
      <ToolButton
        id="numbers"
        label={t`Numbered list`}
        icon={ListOrderedIcon}
        shortcut="Mod+Shift+U"
        pressed={list === "ol"}
        onClick={() =>
          run(({ command }) => command.executeList(list === "ol" ? null : "ol", "decimal"))
        }
      />
    </>
  );
}

function Indents() {
  const { t } = useLingui();
  const { run } = useEditorTools();
  const inList = useEditorValue((state) => state.listType !== null);
  const shortcuts = appleKeyboard ? {} : { less: "Mod+Shift+M", more: "Mod+M" };
  return (
    <>
      <ToolButton
        id="indent-less"
        label={t`Decrease indent`}
        icon={IndentDecreaseIcon}
        {...(shortcuts.less ? { shortcut: shortcuts.less } : {})}
        onClick={() =>
          run(({ command }) =>
            inList ? command.executeListOutdent() : command.executeDecreaseIndent(),
          )
        }
      />
      <ToolButton
        id="indent-more"
        label={t`Increase indent`}
        icon={IndentIncreaseIcon}
        {...(shortcuts.more ? { shortcut: shortcuts.more } : {})}
        onClick={() =>
          run(({ command }) =>
            inList ? command.executeListIndent() : command.executeIncreaseIndent(),
          )
        }
      />
    </>
  );
}

function LineSpacing() {
  const { t, i18n } = useLingui();
  const { run, textInput } = useEditorTools();
  const font = useEditorValue((state) => state.font);
  const current = useEditorValue((state) =>
    state.fixedLineHeight ? null : lineSpacingOf(state.font, state.rowMargin),
  );
  const nearest = LINE_SPACINGS.find(
    (value) => current !== null && Math.abs(value - current) < 0.02,
  );
  return (
    <DropdownMenu>
      <ToolButton
        id="line-spacing"
        label={t`Line spacing`}
        icon={ListChevronsUpDownIcon}
        menu
        trigger={(button) => <DropdownMenuTrigger render={button} />}
      />
      <DropdownMenuContent {...partOfEditor} finalFocus={textInput} align="start">
        <DropdownMenuRadioGroup
          value={nearest ?? null}
          onValueChange={(next: number) =>
            run(({ command }) => command.executeRowMargin(rowMarginFor(font, next)))
          }
        >
          {LINE_SPACINGS.map((value) => (
            <DropdownMenuRadioItem key={value} value={value} closeOnClick className="tabular-nums">
              {i18n.number(value, { minimumFractionDigits: 1 })}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const HOME_TOOLS: ToolUnit[][] = [
  [{ id: "history", priority: 1, content: <History /> }],
  [
    { id: "style", priority: 2, content: <StyleSelect /> },
    { id: "font", priority: 5, content: <FontSelect /> },
    { id: "size", priority: 4, content: <SizeSelect /> },
  ],
  [
    { id: "emphasis", priority: 3, content: <Emphasis /> },
    { id: "strikethrough", priority: 11, content: <Strikethrough /> },
    { id: "color", priority: 7, content: <TextColor /> },
    { id: "highlight", priority: 10, content: <Highlight /> },
  ],
  [{ id: "alignment", priority: 8, content: <Alignments /> }],
  [
    { id: "lists", priority: 6, content: <Lists /> },
    { id: "indent", priority: 9, content: <Indents /> },
    { id: "line-spacing", priority: 12, content: <LineSpacing /> },
  ],
];
