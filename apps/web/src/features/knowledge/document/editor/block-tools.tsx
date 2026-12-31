import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { GripHorizontalIcon, GripVerticalIcon, PlusIcon, XIcon } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  areSameSpots,
  caretSpots,
  noSpots,
  type CaretSpots,
} from "@/features/knowledge/document/editor/block-geometry";
import {
  columnChanges,
  rowChanges,
  type InsertPart,
} from "@/features/knowledge/document/editor/insert-parts";
import { shortcutLabel } from "@/features/knowledge/document/editor/shortcut-label";
import {
  canEditTable,
  editTable,
  type TableChange,
} from "@/features/knowledge/document/editor/table-commands";
import { backTo } from "@/features/knowledge/document/editor/toolbar-state";
import { useBlockDrag } from "@/features/knowledge/document/editor/use-block-drag";
import { cn } from "@/shared/lib/utils";

const HANDLE_LONG_PX = 26;
const HANDLE_SHORT_PX = 18;

function useCaretSpots(editor: Editor, rootRef: React.RefObject<HTMLDivElement | null>) {
  const [spots, setSpots] = useState<CaretSpots>(noSpots);
  useEffect(() => {
    let frame = 0;
    let isUsed = editor.view.hasFocus();
    const { dom } = editor.view;
    const place = () => {
      frame = 0;
      const root = rootRef.current;
      if (!root || editor.isDestroyed) return;
      const next = isUsed ? caretSpots(editor.view, root) : noSpots;
      setSpots((now) => (areSameSpots(now, next) ? now : next));
    };
    const soon = () => {
      frame ||= requestAnimationFrame(place);
    };
    const focused = () => {
      isUsed = true;
      soon();
    };
    const resized = new ResizeObserver(soon);
    resized.observe(dom);
    editor.on("transaction", soon);
    dom.addEventListener("focus", focused);
    dom.addEventListener("scroll", soon, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      editor.off("transaction", soon);
      dom.removeEventListener("focus", focused);
      dom.removeEventListener("scroll", soon, { capture: true });
    };
  }, [editor, rootRef]);
  return spots;
}

function TableHandle({
  editor,
  label,
  parts,
  isRow,
  style,
}: {
  editor: Editor;
  label: string;
  parts: readonly InsertPart[];
  isRow: boolean;
  style: CSSProperties;
}) {
  const { i18n } = useLinguiRuntime();
  const [able, setAble] = useState<ReadonlySet<string>>(new Set());
  const Icon = isRow ? GripVerticalIcon : GripHorizontalIcon;
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) return;
        const possible = parts.filter(({ id }) => canEditTable(editor, id as TableChange));
        setAble(new Set(possible.map(({ id }) => id)));
      }}
    >
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            tabIndex={-1}
            aria-label={label}
            title={label}
            style={style}
            className={cn(
              "absolute grid place-items-center rounded border bg-popover text-muted-foreground shadow-xs hover:text-foreground aria-expanded:bg-primary aria-expanded:text-primary-foreground",
              isRow ? "h-6.5 w-4.5" : "h-4.5 w-6.5",
            )}
            onMouseDown={(event) => event.preventDefault()}
          />
        }
      >
        <Icon aria-hidden="true" className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56" finalFocus={backTo(editor)}>
        {parts.map((part, index) => {
          const isRemoval = index === parts.length - 1;
          const PartIcon = part.icon;
          return (
            <Fragment key={part.id}>
              {isRemoval ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                variant={isRemoval ? "destructive" : "default"}
                disabled={!able.has(part.id)}
                onClick={() => part.run(editor)}
              >
                <PartIcon aria-hidden="true" />
                {i18n._(part.label)}
              </DropdownMenuItem>
            </Fragment>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TableTools({ editor, spots }: { editor: Editor; spots: CaretSpots }) {
  const { t } = useLingui();
  const { cell, table } = spots;
  if (!cell || !table) return null;
  const column = cell.left + cell.width / 2;
  const isColumnSeen = column > table.left && column < table.left + table.width;
  return (
    <>
      {isColumnSeen ? (
        <TableHandle
          editor={editor}
          label={t`Column`}
          parts={columnChanges}
          isRow={false}
          style={{ top: table.top - HANDLE_SHORT_PX / 2, left: column - HANDLE_LONG_PX / 2 }}
        />
      ) : null}
      <TableHandle
        editor={editor}
        label={t`Row`}
        parts={rowChanges}
        isRow
        style={{
          top: cell.top + cell.height / 2 - HANDLE_LONG_PX / 2,
          left: table.left - HANDLE_SHORT_PX / 2,
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        tabIndex={-1}
        aria-label={t`Delete table`}
        title={t`Delete table`}
        style={{ top: table.top, left: table.left + table.width + 8 }}
        className="absolute text-muted-foreground"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editTable(editor, "table")}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </>
  );
}

export function BlockTools({ editor }: { editor: Editor }) {
  const { t } = useLingui();
  const root = useRef<HTMLDivElement>(null);
  const spots = useCaretSpots(editor, root);
  const { hovered, dragging, start } = useBlockDrag(editor, root);
  const { blank } = spots;
  const openMenu = () => {
    editor.view.focus();
    editor.view.dispatch(editor.state.tr.insertText("/").scrollIntoView());
  };
  return (
    <div
      ref={root}
      data-document-block-tools=""
      className="pointer-events-none absolute inset-0 z-10 *:pointer-events-auto max-md:hidden"
    >
      {hovered ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={t`Move block`}
          title={`${t`Move block`} · ${shortcutLabel("Alt+Shift+↑")} ${shortcutLabel("Alt+Shift+↓")}`}
          data-document-grip=""
          style={{ top: dragging ? dragging.block.top : hovered.top, left: -34 }}
          className="absolute grid h-6.5 w-5 cursor-grab touch-none place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
          onPointerDown={start}
        >
          <GripVerticalIcon aria-hidden="true" className="size-4" />
        </button>
      ) : null}
      {dragging ? (
        <div
          aria-hidden="true"
          style={{ top: dragging.block.top - 3, height: dragging.block.height + 6 }}
          className="pointer-events-none! absolute -inset-x-2 rounded-md bg-primary/10"
        />
      ) : null}
      {dragging && dragging.line !== null ? (
        <div
          aria-hidden="true"
          style={{ top: dragging.line }}
          className="pointer-events-none! absolute inset-x-0 h-0.5 rounded-full bg-primary"
        />
      ) : null}
      {blank ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          tabIndex={-1}
          aria-label={t`Insert`}
          title={t`Insert`}
          data-document-plus=""
          style={{ top: blank.top + blank.height / 2 - 14, left: -38 }}
          className="absolute text-muted-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={openMenu}
        >
          <PlusIcon aria-hidden="true" />
        </Button>
      ) : null}
      <TableTools editor={editor} spots={spots} />
    </div>
  );
}
