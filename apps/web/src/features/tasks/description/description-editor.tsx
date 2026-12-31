import { getSchema } from "@tiptap/core";
import { useBlocker } from "@tanstack/react-router";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { openDescription } from "@/features/tasks/description/from-markdown";
import { PlainEditor } from "@/features/tasks/description/plain-editor";
import {
  RichEditor,
  type EditorActions,
  type EditorStart,
} from "@/features/tasks/description/rich-editor";
import { SaveProblem, SaveStatus } from "@/features/tasks/description/save-status";
import { descriptionExtensions } from "@/features/tasks/description/schema";
import { useDescriptionAutosave } from "@/features/tasks/description/use-description-autosave";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { textBaseOf } from "@/features/tasks/inline/use-direct-save";
import { useReachableWithKeyboard } from "@/features/tasks/inline/use-reachable-with-keyboard";
import { useReportUnsavedText } from "@/shared/overlays/unsaved-text";

const readingSchema = getSchema(
  descriptionExtensions({ taskCheckbox: "", openToggle: "", closeToggle: "" }),
);

export type EditorLeave = { openToggles: boolean[]; returnFocus: boolean };

export default function DescriptionEditor({
  task,
  start,
  height,
  openToggles,
  slot,
  onLeave,
}: {
  task: TaskDetail;
  start: EditorStart;
  height: number;
  openToggles: readonly boolean[];
  slot: HTMLElement | null;
  onLeave: (leave: EditorLeave) => void;
}) {
  const { autosave, state } = useDescriptionAutosave(task);
  const [source] = useState(() => task.description ?? "");
  const [isRich] = useState(() => openDescription(readingSchema, source) !== null);
  const boxRef = useRef<HTMLDivElement>(null);
  const actions = useRef<EditorActions>(null);
  const menuOpen = useRef(false);
  const deleted = useTaskDeleted();
  const stuck =
    state.status === "error" || state.status === "conflict" || state.status === "too_long";
  useReportUnsavedText(stuck || (deleted && state.status === "pending"));
  useReachableWithKeyboard(boxRef);
  useBlocker({
    shouldBlockFn: async () => !(await autosave.flush()),
    disabled: deleted || stuck || state.status === "idle" || state.status === "saved",
    enableBeforeUnload: false,
  });

  const left = useRef(false);
  const leave = async (returnFocus: boolean) => {
    if (!(await autosave.flush()) || left.current) return;
    const focused = document.activeElement;
    if (!returnFocus && focused && isInside(focused)) return;
    left.current = true;
    onLeave({ openToggles: actions.current?.openToggles() ?? [], returnFocus });
  };
  const isInside = (element: Element) =>
    boxRef.current?.contains(element) === true || slot?.contains(element) === true;

  const latest = textBaseOf(task, "description");
  const adopt = useEffectEvent((version: number) => {
    const result = autosave.rebase({ ...latest, version });
    if (result !== "replaced") return;
    if (actions.current?.replaceWith(task.description ?? "") === false) void leave(false);
  });
  useEffect(() => adopt(task.version), [task.version]);

  useEffect(
    () => () => {
      void autosave.flush().finally(autosave.dispose);
    },
    [autosave],
  );

  const onBlur = (event: FocusEvent) => {
    if (menuOpen.current || deleted) return;
    if (!document.hasFocus()) return void autosave.flush();
    if (event.relatedTarget instanceof Element && isInside(event.relatedTarget)) return;
    void leave(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || deleted) return;
    const submits = event.key === "Enter" && (event.metaKey || event.ctrlKey);
    if (event.key !== "Escape" && !submits) return;
    event.preventDefault();
    event.stopPropagation();
    void leave(true);
  };
  const takeTheirs = () => {
    const text = autosave.takeTheirs();
    if (actions.current?.replaceWith(text) === false) void leave(true);
  };

  const editor = isRich ? (
    <RichEditor
      ref={actions}
      locked={deleted}
      source={source}
      start={start}
      height={height}
      openToggles={openToggles}
      slot={slot}
      onChange={autosave.change}
      onMenuOpenChange={(open) => {
        menuOpen.current = open;
      }}
    />
  ) : (
    <PlainEditor ref={actions} locked={deleted} source={source} onChange={autosave.change} />
  );
  return (
    <div ref={boxRef} onBlur={onBlur} onKeyDown={onKeyDown} data-description-editor="">
      {editor}
      {deleted ? null : (
        <SaveProblem
          state={state}
          onRetry={() => void autosave.flush()}
          onKeepMine={() => void autosave.keepMine()}
          onTakeTheirs={takeTheirs}
        />
      )}
      {slot ? createPortal(<SaveStatus state={state} />, slot) : null}
    </div>
  );
}
