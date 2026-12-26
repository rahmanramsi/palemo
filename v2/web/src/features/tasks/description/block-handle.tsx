import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  deleteUnit,
  dropIndexAt,
  firstLineTop,
  insertAfterUnit,
  moveUnit,
  moveUnitBy,
  siblingRects,
  unitAtSelection,
  unitAtY,
  type Unit,
} from "@/features/tasks/description/blocks";
import { cn } from "@/shared/lib/utils";

const dragStartsAfterPx = 4;
const scrollEdgePx = 56;
const scrollStepPx = 12;

type Drag = { unit: Unit; startY: number; moving: boolean };

function scrollParentOf(element: HTMLElement): HTMLElement | Window {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return window;
}

function scrollNearEdge(element: HTMLElement, y: number) {
  const parent = scrollParentOf(element);
  const bounds =
    parent instanceof Window
      ? { top: 0, bottom: parent.innerHeight }
      : parent.getBoundingClientRect();
  if (y < bounds.top + scrollEdgePx) parent.scrollBy({ top: -scrollStepPx });
  else if (y > bounds.bottom - scrollEdgePx) parent.scrollBy({ top: scrollStepPx });
}

export function BlockHandle({
  editor,
  container,
  besideLine,
  slot,
  onMenuOpenChange,
}: {
  editor: Editor;
  container: HTMLElement;
  besideLine: boolean;
  slot: HTMLElement | null;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const [top, setTop] = useState<number | null>(null);
  const [line, setLine] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const unitRef = useRef<Unit | null>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    if (!besideLine) return;
    const place = (unit: Unit | null) => {
      unitRef.current = unit;
      const first = unit ? firstLineTop(editor.view, unit) : null;
      if (!first) return setTop(null);
      setTop(first.top + first.height / 2 - container.getBoundingClientRect().top);
    };
    const onMove = (event: PointerEvent) => {
      if (drag.current || event.pointerType === "touch") return;
      const bounds = container.getBoundingClientRect();
      const near =
        event.clientX > bounds.left - 64 &&
        event.clientX < bounds.right &&
        event.clientY >= bounds.top - 4 &&
        event.clientY <= bounds.bottom + 4;
      if (near) place(unitAtY(editor.view, event.clientY));
    };
    const onChange = () => {
      if (!drag.current) place(unitAtSelection(editor.state));
    };
    const unitStillThere = () => {
      const unit = unitRef.current;
      return unit && editor.state.doc.nodeAt(unit.pos)?.eq(unit.node) ? unit : null;
    };
    const resized = new ResizeObserver(() => {
      if (!drag.current) place(unitStillThere() ?? unitAtSelection(editor.state));
    });
    resized.observe(container);
    const frame = requestAnimationFrame(onChange);
    document.addEventListener("pointermove", onMove);
    editor.on("transaction", onChange);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      document.removeEventListener("pointermove", onMove);
      editor.off("transaction", onChange);
    };
  }, [editor, container, besideLine]);

  const current = (): Unit | null => {
    if (!besideLine) return unitAtSelection(editor.state);
    const unit = unitRef.current;
    if (!unit) return null;
    const node = editor.state.doc.nodeAt(unit.pos);
    return node?.eq(unit.node) ? unit : unitAtSelection(editor.state);
  };
  const [menuUnit, setMenuUnit] = useState<Unit | null>(null);
  const changeMenu = (open: boolean) => {
    if (open) setMenuUnit(current());
    setMenuOpen(open);
    onMenuOpenChange(open);
  };
  const run = (change: (unit: Unit) => ReturnType<typeof moveUnit>) => {
    const unit = menuUnit;
    if (!unit) return;
    const tr = change(unit);
    if (tr) editor.view.dispatch(tr);
    requestAnimationFrame(() => editor.view.focus());
  };

  const endDrag = (event: ReactPointerEvent) => {
    const active = drag.current;
    drag.current = null;
    setLine(null);
    if (!active?.moving) return;
    suppressClick.current = true;
    setTimeout(() => {
      suppressClick.current = false;
    });
    if (event.type === "pointercancel") return;
    const index = dropIndexAt(siblingRects(editor.view, active.unit), event.clientY);
    const tr = moveUnit(editor.state, active.unit, index);
    if (tr) editor.view.dispatch(tr);
    editor.view.focus();
  };
  const onPointerMove = (event: ReactPointerEvent) => {
    const active = drag.current;
    if (!active) return;
    if (!active.moving && Math.abs(event.clientY - active.startY) < dragStartsAfterPx) return;
    active.moving = true;
    scrollNearEdge(container, event.clientY);
    const rects = siblingRects(editor.view, active.unit).filter((r) => r.height > 0);
    const index = dropIndexAt(rects, event.clientY);
    const edge = index < rects.length ? rects[index]?.top : rects.at(-1)?.bottom;
    if (edge !== undefined) setLine(edge - container.getBoundingClientRect().top);
  };

  const buttonClass = cn("text-muted-foreground", besideLine ? "size-6" : "pointer-coarse:size-11");
  const controls = (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className={buttonClass}
        aria-label={t`Insert block below`}
        title={t`Insert block below`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          const unit = current();
          if (!unit) return;
          editor.view.dispatch(insertAfterUnit(editor.state, unit));
          editor.view.focus();
        }}
        data-description-insert=""
      >
        <PlusIcon aria-hidden="true" />
      </Button>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={(open) => {
          if (!open) changeMenu(false);
        }}
      >
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={cn(buttonClass, "cursor-grab touch-none active:cursor-grabbing")}
              aria-label={t`Move or delete block`}
              title={t`Move or delete block`}
              onPointerDown={(event) => {
                const unit = event.button === 0 ? current() : null;
                if (!unit) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { unit, startY: event.clientY, moving: false };
              }}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onClick={() => {
                if (!suppressClick.current && !menuOpen) changeMenu(true);
              }}
              data-description-grip=""
            />
          }
        >
          <GripVerticalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuItem
            disabled={!menuUnit || menuUnit.index === 0}
            onClick={() => run((unit) => moveUnitBy(editor.state, unit, -1))}
          >
            <ArrowUpIcon aria-hidden="true" />
            {t`Move up`}
            <DropdownMenuShortcut>Alt+Shift+↑</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!menuUnit || menuUnit.index === menuUnit.parent.childCount - 1}
            onClick={() => run((unit) => moveUnitBy(editor.state, unit, 1))}
          >
            <ArrowDownIcon aria-hidden="true" />
            {t`Move down`}
            <DropdownMenuShortcut>Alt+Shift+↓</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            disabled={!menuUnit}
            onClick={() => run((unit) => deleteUnit(editor.state, unit))}
          >
            <Trash2Icon aria-hidden="true" />
            {t`Delete`}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
  const dropLine =
    line === null ? null : (
      <div
        aria-hidden="true"
        style={{ top: line }}
        className="pointer-events-none absolute inset-x-0 z-10 h-0.5 -translate-y-px rounded-full bg-primary"
      />
    );
  if (!besideLine) {
    return (
      <>
        {dropLine}
        {slot ? createPortal(controls, slot) : null}
      </>
    );
  }
  return (
    <>
      {dropLine}
      <div
        style={{ top: top ?? 0 }}
        className={cn(
          "absolute end-full z-10 me-1 flex -translate-y-1/2 items-center",
          top === null && "invisible",
        )}
      >
        {controls}
      </div>
    </>
  );
}
