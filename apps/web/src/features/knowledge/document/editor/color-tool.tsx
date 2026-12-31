import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { BaselineIcon, HighlighterIcon, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { setHighlight, setTextColor } from "@/features/knowledge/document/editor/formatting";
import { highlightColors, textColors } from "@/features/knowledge/document/editor/palette";
import {
  backTo,
  holdSelection,
  type ToolProps,
} from "@/features/knowledge/document/editor/toolbar-state";
import { ToolButton, ToolTip } from "@/features/knowledge/document/editor/toolbar-tool";
import { cn } from "@/shared/lib/utils";

type ColorProps = {
  editor: Editor;
  color: string | null;
  isDisabled: boolean;
  tool?: ToolProps;
};

function ColorTool({
  editor,
  color: current,
  isDisabled,
  tool,
  icon,
  label,
  none,
  colors,
  columns,
  unset,
  onPick,
}: ColorProps & {
  icon: LucideIcon;
  label: string;
  none: string;
  colors: typeof highlightColors;
  columns: string;
  unset: string;
  onPick: (editor: Editor, color: string | null) => void;
}) {
  const { i18n } = useLinguiRuntime();
  const [isOpen, setIsOpen] = useState(false);
  const pick = (color: string | null) => {
    setIsOpen(false);
    onPick(editor, color);
  };
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <ToolTip label={label}>
        <PopoverTrigger
          disabled={isDisabled}
          render={
            <ToolButton
              icon={icon}
              aria-label={label}
              className="relative"
              disabled={isDisabled}
              {...tool}
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-2 bottom-1 h-0.75 rounded-full ring-1 ring-foreground/25 pointer-coarse:inset-x-3 pointer-coarse:bottom-2"
                style={{ backgroundColor: current ?? unset }}
              />
            </ToolButton>
          }
        />
      </ToolTip>
      <PopoverContent
        align="start"
        aria-label={label}
        className="w-auto gap-1 p-1.5"
        initialFocus={(openedBy) => openedBy !== "touch"}
        finalFocus={backTo(editor)}
        onMouseDown={holdSelection}
        onKeyDownCapture={(event) => {
          if (event.key === "Escape") setIsOpen(false);
        }}
      >
        <Button
          type="button"
          variant="ghost"
          aria-pressed={current === null}
          className="h-8 justify-start px-2 font-normal pointer-coarse:h-11"
          onClick={() => pick(null)}
        >
          {none}
        </Button>
        <div role="group" aria-label={label} className={cn("grid gap-1", columns)}>
          {colors.map(({ color, label: name }) => (
            <ToolTip key={color} label={i18n._(name)}>
              <Button
                type="button"
                variant="ghost"
                aria-label={i18n._(name)}
                aria-pressed={current === color}
                className="size-8 p-0 aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-inset pointer-coarse:size-11 pointer-coarse:px-0"
                onClick={() => pick(color)}
              >
                <span
                  aria-hidden="true"
                  className="size-5 shrink-0 rounded-full ring-1 ring-foreground/25"
                  style={{ backgroundColor: color }}
                />
              </Button>
            </ToolTip>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function HighlightTool(props: ColorProps) {
  const { t } = useLingui();
  return (
    <ColorTool
      {...props}
      icon={HighlighterIcon}
      label={t`Highlight`}
      none={t`No highlight`}
      colors={highlightColors}
      columns="grid-cols-6"
      unset="transparent"
      onPick={setHighlight}
    />
  );
}

export function TextColorTool(props: ColorProps) {
  const { t } = useLingui();
  return (
    <ColorTool
      {...props}
      icon={BaselineIcon}
      label={t`Text color`}
      none={t`Automatic`}
      colors={textColors}
      columns="grid-cols-5"
      unset="currentColor"
      onPick={setTextColor}
    />
  );
}
