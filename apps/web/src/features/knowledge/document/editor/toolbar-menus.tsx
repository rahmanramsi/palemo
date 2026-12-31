import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { LinkIcon, PlusIcon } from "lucide-react";
import { Fragment, useRef, useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEditorHook } from "@/features/knowledge/document/editor/editor-hooks";
import {
  setTextStyle,
  type Formatting,
  type TextStyle,
} from "@/features/knowledge/document/editor/formatting";
import { menuParts } from "@/features/knowledge/document/editor/insert-parts";
import { LinkForm } from "@/features/knowledge/document/editor/link-form";
import { insertTable } from "@/features/knowledge/document/editor/table-commands";
import { TableSize } from "@/features/knowledge/document/editor/table-size";
import { backTo, type ToolProps } from "@/features/knowledge/document/editor/toolbar-state";
import { ToolButton, ToolTip } from "@/features/knowledge/document/editor/toolbar-tool";
import { cn } from "@/shared/lib/utils";

type MenuProps = { editor: Editor; formatting: Formatting; tool: ToolProps };

export function InsertTool({
  editor,
  formatting,
  tool,
  onPicture,
}: MenuProps & { onPicture?: (() => void) | undefined }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const [isOpen, setIsOpen] = useState(false);
  const [isSizing, setIsSizing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const goesToSize = useRef(false);
  const label = t`Insert`;
  return (
    <>
      <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
        <ToolTip label={label}>
          <DropdownMenuTrigger
            render={<ToolButton ref={button} icon={PlusIcon} aria-label={label} {...tool} />}
          />
        </ToolTip>
        <DropdownMenuContent
          align="start"
          className="w-52"
          finalFocus={() => {
            if (goesToSize.current) {
              goesToSize.current = false;
              setIsSizing(true);
              return false;
            }
            return backTo(editor)();
          }}
        >
          {menuParts(formatting.takesPictures).map((group, index) => (
            <Fragment key={group.id}>
              {index > 0 ? <DropdownMenuSeparator /> : null}
              {group.items.map((part) => {
                const Icon = part.icon;
                return (
                  <DropdownMenuItem
                    key={part.id}
                    disabled={part.id === "table" && formatting.inTable}
                    onClick={() => {
                      if (part.id === "table") goesToSize.current = true;
                      else if (part.id === "image" && onPicture) onPicture();
                      else part.run(editor);
                    }}
                  >
                    <Icon aria-hidden="true" />
                    {i18n._(part.label)}
                  </DropdownMenuItem>
                );
              })}
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Popover open={isSizing} onOpenChange={setIsSizing}>
        <PopoverContent
          anchor={button}
          align="start"
          aria-label={t`Table size`}
          className="w-auto"
          initialFocus={false}
          finalFocus={backTo(editor)}
        >
          <TableSize
            onPick={(rows, columns) => {
              setIsSizing(false);
              insertTable(editor, rows, columns);
            }}
          />
        </PopoverContent>
      </Popover>
    </>
  );
}

const styleLook: Readonly<Record<TextStyle, string>> = {
  text: "",
  "1": "text-lg font-semibold",
  "2": "text-base font-semibold",
  "3": "text-sm font-semibold",
};

export function StyleTool({
  editor,
  formatting,
  tool,
  className,
}: Omit<MenuProps, "tool"> & { tool?: ToolProps; className: string }) {
  const { t } = useLingui();
  const styles: { value: TextStyle; label: string }[] = [
    { value: "text", label: t`Normal text` },
    { value: "1", label: t`Large heading` },
    { value: "2", label: t`Medium heading` },
    { value: "3", label: t`Small heading` },
  ];
  return (
    <Select
      value={formatting.style}
      items={styles}
      onValueChange={(style) => {
        if (style) setTextStyle(editor, style);
      }}
    >
      <SelectTrigger
        aria-label={t`Text style`}
        className={cn(
          "h-8! border-transparent px-2 hover:bg-muted pointer-coarse:h-11! dark:bg-transparent dark:hover:bg-muted/50",
          className,
        )}
        {...tool}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        align="start"
        className="w-48"
        finalFocus={backTo(editor)}
      >
        {styles.map(({ value, label }) => (
          <SelectItem key={value} value={value}>
            <span className={styleLook[value]}>{label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function LinkTool({ editor, formatting, tool }: MenuProps) {
  const { t } = useLingui();
  const [isOpen, setIsOpen] = useState(false);
  useEditorHook(editor, "editLink", !formatting.isPlain, () => setIsOpen(true));
  const label = t`Link`;
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <ToolTip label={label} keys="Mod+K">
        <PopoverTrigger
          render={
            <ToolButton
              icon={LinkIcon}
              aria-label={label}
              isPressed={formatting.href !== null}
              disabled={formatting.isPlain}
              {...tool}
            />
          }
        />
      </ToolTip>
      <PopoverContent align="start" className="w-84" aria-label={label} finalFocus={backTo(editor)}>
        <LinkForm editor={editor} href={formatting.href} onDone={() => setIsOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
