import { useLingui } from "@lingui/react/macro";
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
import { blockSetFor } from "@/shared/editor/block-set";
import { useTaskUploads } from "@/features/tasks/attachments/task-uploads";
import { PlainEditor } from "@/features/tasks/description/plain-editor";
import { RichEditor, type EditorActions } from "@/shared/editor/rich-editor";
import { SaveProblem, SaveStatus } from "@/features/tasks/description/save-status";
import { isSubmitKey } from "@/shared/editor/submit-key";
import type { EditorStart } from "@/shared/editor/start-editing";
import { useDescriptionAutosave } from "@/features/tasks/description/use-description-autosave";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { textBaseOf } from "@/features/tasks/inline/use-direct-save";
import { useReachableWithKeyboard } from "@/features/tasks/inline/use-reachable-with-keyboard";
import { useReportUnsavedText } from "@/shared/overlays/unsaved-text";

export type EditorLeave = { openToggles: boolean[]; returnFocus: boolean };

export default function DescriptionEditor({
  task,
  start,
  height,
  openToggles,
  slot,
  readTyped,
  onLeave,
}: {
  task: TaskDetail;
  start: EditorStart;
  height: number;
  openToggles: readonly boolean[];
  slot: HTMLElement | null;
  readTyped: () => string;
  onLeave: (leave: EditorLeave) => void;
}) {
  const { t } = useLingui();
  const { autosave, state } = useDescriptionAutosave(task);
  const [source] = useState(() => task.description ?? "");
  const [isRich] = useState(() => blockSetFor(source, "full", false) !== null);
  const boxRef = useRef<HTMLDivElement>(null);
  const actions = useRef<EditorActions>(null);
  const menuOpen = useRef(false);
  const deleted = useTaskDeleted();
  const uploads = useTaskUploads();
  const attach = uploads ? (files: File[]) => uploads.add(files, "task") : undefined;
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
  const leaveOnKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || deleted) return;
    if (event.key !== "Escape" && !isSubmitKey(event)) return;
    event.preventDefault();
    event.stopPropagation();
    void leave(true);
  };
  const leaveBeforeEditor = (event: KeyboardEvent) => {
    if (isSubmitKey(event) && boxRef.current?.contains(event.target as Element)) leaveOnKey(event);
  };
  const takeTheirs = () => {
    const text = autosave.takeTheirs();
    if (actions.current?.replaceWith(text) === false) void leave(true);
  };

  const editor = isRich ? (
    <RichEditor
      ref={actions}
      tools="full"
      nodes="full"
      blocksBesideText
      attributes={{ "aria-label": t`Description` }}
      placeholder={t`Add description`}
      placeholderOnEveryLine
      textClassName="min-h-6 text-base/6 md:text-sm/6"
      locked={deleted}
      source={source}
      start={start}
      readTyped={readTyped}
      height={height}
      openToggles={openToggles}
      slot={slot}
      onChange={autosave.change}
      onFiles={attach}
      onMenuOpenChange={(open) => {
        menuOpen.current = open;
      }}
    />
  ) : (
    <PlainEditor
      ref={actions}
      locked={deleted}
      source={source}
      readTyped={readTyped}
      onChange={autosave.change}
      onFiles={attach}
    />
  );
  return (
    <div
      ref={boxRef}
      onBlur={onBlur}
      onKeyDownCapture={leaveBeforeEditor}
      onKeyDown={leaveOnKey}
      data-description-editor=""
    >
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
