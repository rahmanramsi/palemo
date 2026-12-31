import { useLingui } from "@lingui/react/macro";
import type { ChainedCommands, Editor } from "@tiptap/core";
import {
  BoldIcon,
  CodeIcon,
  EllipsisIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  Redo2Icon,
  StrikethroughIcon,
  QuoteIcon,
  UnderlineIcon,
  Undo2Icon,
  type LucideIcon,
} from "lucide-react";
import { Fragment, useRef, useState } from "react";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useEditorHook } from "@/features/knowledge/document/editor/editor-hooks";
import { shortcutLabel } from "@/features/knowledge/document/editor/shortcut-label";
import { HighlightTool } from "@/features/knowledge/document/editor/color-tool";
import {
  InsertTool,
  LinkTool,
  StyleTool,
} from "@/features/knowledge/document/editor/toolbar-menus";
import {
  backTo,
  focusTool,
  holdSelection,
  leaveOnEscape,
  moveInToolbar,
  useFormatting,
  useToolbarRoom,
  type ToolbarRoom,
  type ToolProps,
} from "@/features/knowledge/document/editor/toolbar-state";
import { ToolButton, ToolTip } from "@/features/knowledge/document/editor/toolbar-tool";
import { cn } from "@/shared/lib/utils";

type Toggle = {
  id: string;
  label: string;
  icon: LucideIcon;
  keys: string;
  isOn?: boolean;
  isOff: boolean;
  run: (chain: ChainedCommands) => ChainedCommands;
};
type Place = Toggle | "insert" | "style" | "highlight" | "link" | "more";

const hiddenIn: Readonly<Record<ToolbarRoom, ReadonlySet<string>>> = {
  wide: new Set(),
  medium: new Set(["strike", "code", "bullet-list", "ordered-list", "quote"]),
  narrow: new Set([
    "undo",
    "redo",
    "italic",
    "underline",
    "strike",
    "code",
    "bullet-list",
    "ordered-list",
    "quote",
  ]),
};

export function DocumentToolbar({
  editor,
  onPicture,
  className,
}: {
  editor: Editor;
  onPicture?: () => void;
  className?: string;
}) {
  const { t } = useLingui();
  const toolbar = useRef<HTMLDivElement>(null);
  const formatting = useFormatting(editor);
  const room = useToolbarRoom(toolbar);
  const [current, setCurrent] = useState("insert");
  useEditorHook(editor, "focusToolbar", true, () => focusTool(toolbar.current));

  const { isPlain } = formatting;
  const mark = (
    id: string,
    label: string,
    icon: LucideIcon,
    keys: string,
    isOn: boolean,
    run: Toggle["run"],
  ): Toggle => ({ id, label, icon, keys, isOn, isOff: isPlain, run });
  const block = (
    id: string,
    label: string,
    icon: LucideIcon,
    keys: string,
    isOn: boolean,
    run: Toggle["run"],
  ): Toggle => ({ id, label, icon, keys, isOn, isOff: false, run });
  const groups: Place[][] = [
    ["insert"],
    [
      {
        id: "undo",
        label: t`Undo`,
        icon: Undo2Icon,
        keys: "Mod+Z",
        isOff: !formatting.canUndo,
        run: (chain) => chain.undo(),
      },
      {
        id: "redo",
        label: t`Redo`,
        icon: Redo2Icon,
        keys: "Mod+Shift+Z",
        isOff: !formatting.canRedo,
        run: (chain) => chain.redo(),
      },
    ],
    ["style"],
    [
      mark("bold", t`Bold`, BoldIcon, "Mod+B", formatting.bold, (c) => c.toggleBold()),
      mark("italic", t`Italic`, ItalicIcon, "Mod+I", formatting.italic, (c) => c.toggleItalic()),
      mark("underline", t`Underline`, UnderlineIcon, "Mod+U", formatting.underline, (c) =>
        c.toggleUnderline(),
      ),
      mark("strike", t`Strikethrough`, StrikethroughIcon, "Mod+Shift+S", formatting.strike, (c) =>
        c.toggleStrike(),
      ),
      "highlight",
      mark("code", t`Code`, CodeIcon, "Mod+E", formatting.code, (c) => c.toggleCode()),
    ],
    [
      block("bullet-list", t`Bulleted list`, ListIcon, "Mod+Shift+8", formatting.bulletList, (c) =>
        c.toggleBulletList(),
      ),
      block(
        "ordered-list",
        t`Numbered list`,
        ListOrderedIcon,
        "Mod+Shift+7",
        formatting.orderedList,
        (c) => c.toggleOrderedList(),
      ),
      block("quote", t`Quote`, QuoteIcon, "Mod+Shift+B", formatting.quote, (c) =>
        c.toggleBlockquote(),
      ),
      "link",
      ...(room === "wide" ? [] : (["more"] as const)),
    ],
  ];
  const idOf = (place: Place) => (typeof place === "string" ? place : place.id);
  const isShown = (place: Place) => !hiddenIn[room].has(idOf(place));
  const shown = groups.map((group) => group.filter(isShown)).filter((group) => group.length > 0);
  const hidden = groups
    .flat()
    .filter((place): place is Toggle => typeof place !== "string" && !isShown(place));
  const start = shown.flat().some((place) => idOf(place) === current) ? current : "insert";
  const toolProps = (id: string): ToolProps => ({
    "data-tool": id,
    tabIndex: id === start ? 0 : -1,
  });
  const run = (toggle: Toggle) => toggle.run(editor.chain().focus()).run();
  const moreLabel = t`More formatting`;

  const draw = (place: Place) => {
    const tool = toolProps(idOf(place));
    const menu = { editor, formatting, tool };
    if (place === "insert") return <InsertTool {...menu} onPicture={onPicture} />;
    if (place === "style")
      return <StyleTool {...menu} className={room === "narrow" ? "w-30" : "w-36"} />;
    if (place === "highlight") {
      return (
        <HighlightTool
          editor={editor}
          color={formatting.highlight}
          isDisabled={isPlain}
          tool={tool}
        />
      );
    }
    if (place === "link") return <LinkTool {...menu} />;
    if (place === "more") {
      return (
        <DropdownMenu>
          <ToolTip label={moreLabel}>
            <DropdownMenuTrigger
              render={<ToolButton icon={EllipsisIcon} aria-label={moreLabel} {...tool} />}
            />
          </ToolTip>
          <DropdownMenuContent align="end" className="w-56" finalFocus={backTo(editor)}>
            {hidden.map((toggle) => {
              const inside = (
                <>
                  <toggle.icon aria-hidden="true" />
                  {toggle.label}
                  <DropdownMenuShortcut>{shortcutLabel(toggle.keys)}</DropdownMenuShortcut>
                </>
              );
              return toggle.isOn === undefined ? (
                <DropdownMenuItem
                  key={toggle.id}
                  disabled={toggle.isOff}
                  onClick={() => run(toggle)}
                >
                  {inside}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuCheckboxItem
                  key={toggle.id}
                  closeOnClick
                  checked={toggle.isOn}
                  disabled={toggle.isOff}
                  onCheckedChange={() => run(toggle)}
                >
                  {inside}
                </DropdownMenuCheckboxItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    return (
      <ToolTip label={place.label} keys={place.keys}>
        <ToolButton
          icon={place.icon}
          aria-label={place.label}
          isPressed={place.isOn}
          disabled={place.isOff}
          onClick={() => run(place)}
          {...tool}
        />
      </ToolTip>
    );
  };

  return (
    <div
      ref={toolbar}
      role="toolbar"
      aria-label={t`Text format`}
      data-document-toolbar=""
      className={cn(
        "flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]",
        className,
      )}
      onMouseDown={holdSelection}
      onKeyDownCapture={(event) => leaveOnEscape(event, backTo(editor))}
      onKeyDown={moveInToolbar}
      onFocus={(event) => {
        const id = event.target.closest<HTMLElement>("[data-tool]")?.dataset["tool"];
        if (id && event.currentTarget.contains(event.target)) setCurrent(id);
      }}
    >
      {shown.map((group, index) => (
        <Fragment key={idOf(group[0] as Place)}>
          {index > 0 ? (
            <span aria-hidden="true" className="mx-1.5 h-5 w-px shrink-0 bg-border" />
          ) : null}
          {group.map((place) => (
            <Fragment key={idOf(place)}>{draw(place)}</Fragment>
          ))}
        </Fragment>
      ))}
    </div>
  );
}
