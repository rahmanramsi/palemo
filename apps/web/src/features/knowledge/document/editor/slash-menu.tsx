import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import type { Editor } from "@tiptap/core";
import { Fragment, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { Popover, PopoverContent } from "@/components/ui/popover";
import {
  setHook,
  slashPartsOf,
  useEditorHook,
  type SlashParts,
} from "@/features/knowledge/document/editor/editor-hooks";
import type {
  InsertPart,
  InsertPartGroup,
} from "@/features/knowledge/document/editor/insert-parts";
import { insertTable } from "@/features/knowledge/document/editor/table-commands";
import { TableSize } from "@/features/knowledge/document/editor/table-size";
import { optionId, type PopupState } from "@/shared/editor/popup-list";
import { cn } from "@/shared/lib/utils";

function PartList({
  id,
  state,
  onActive,
}: {
  id: string;
  state: PopupState<InsertPartGroup, InsertPart>;
  onActive: (id: string) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const list = useRef<HTMLDivElement>(null);
  const { entries, active, pick } = state;
  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div
      ref={list}
      id={id}
      role="listbox"
      aria-label={t`Insert`}
      data-document-insert=""
      className="max-h-96 w-56 overflow-y-auto overscroll-contain rounded-xl bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10"
    >
      {entries.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">{t`No matches`}</p>
      ) : null}
      {entries.map((group, index) => (
        <Fragment key={group.id}>
          {index > 0 ? <div aria-hidden="true" className="-mx-1 my-1 h-px bg-border" /> : null}
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                id={optionId(id, item.id)}
                role="option"
                aria-selected={item.id === active}
                className={cn(
                  "flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 text-sm select-none pointer-coarse:min-h-11",
                  item.id === active && "bg-accent text-accent-foreground",
                )}
                onPointerMove={() => {
                  if (item.id !== active) onActive(item.id);
                }}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(item)}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                {i18n._(item.label)}
              </div>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}

function OpenList({ editor, parts }: { editor: Editor; parts: SlashParts }) {
  const id = useId();
  const { store, element } = parts;
  const state = useSyncExternalStore(store.subscribe, store.get);
  const isOpen = state !== null;
  const active = state?.active;
  useEffect(() => {
    if (!isOpen || editor.isDestroyed) return;
    const { dom } = editor.view;
    dom.setAttribute("aria-controls", id);
    dom.setAttribute("aria-expanded", "true");
    if (active) dom.setAttribute("aria-activedescendant", optionId(id, active));
    else dom.removeAttribute("aria-activedescendant");
    return () => {
      ["aria-controls", "aria-expanded", "aria-activedescendant"].forEach((name) =>
        dom.removeAttribute(name),
      );
    };
  }, [editor, id, isOpen, active]);
  if (!state) return null;
  return createPortal(
    <PartList id={id} state={state} onActive={(next) => store.set({ ...state, active: next })} />,
    element,
  );
}

function caretBox(editor: Editor) {
  return {
    getBoundingClientRect: () => {
      const { left, top, bottom } = editor.view.coordsAtPos(editor.state.selection.head);
      return new DOMRect(left, top, 0, bottom - top);
    },
    contextElement: editor.view.dom,
  };
}

export function SlashMenu({ editor, onPicture }: { editor: Editor; onPicture?: () => void }) {
  const { t } = useLingui();
  const [isSizing, setIsSizing] = useState(false);
  const parts = slashPartsOf(editor);
  useEditorHook(editor, "chooseTableSize", true, () => setIsSizing(true));
  useEffect(
    () => (onPicture ? setHook(editor, "choosePicture", onPicture) : undefined),
    [editor, onPicture],
  );
  return (
    <>
      {parts ? <OpenList editor={editor} parts={parts} /> : null}
      <Popover open={isSizing} onOpenChange={setIsSizing}>
        <PopoverContent
          anchor={caretBox(editor)}
          align="start"
          aria-label={t`Table size`}
          className="w-auto"
          initialFocus={false}
          finalFocus={() => {
            editor.view.focus();
            return false;
          }}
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
