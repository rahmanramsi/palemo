import { useLingui } from "@lingui/react/macro";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { Button } from "@/components/ui/button";
import { taskFieldAccess } from "@/features/tasks/edit-model";
import { focusFirst } from "@/features/tasks/inline/focus-first";
import { LockedValue } from "@/features/tasks/inline/inline-trigger";
import { onPlainTextClick } from "@/features/tasks/inline/text-click";
import { TaskAttachments } from "@/features/tasks/attachments/task-attachments";
import { useTaskUploads } from "@/features/tasks/attachments/task-uploads";
import type { EditorStart } from "@/shared/editor/start-editing";
import { useFileDrop } from "@/shared/editor/use-file-drop";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { cn } from "@/shared/lib/utils";

const DescriptionEditor = lazyWithRetry(
  () => import("@/features/tasks/description/description-editor"),
);
const HEADING_ID = "task-details-heading";
const preloadEditor = () => void DescriptionEditor.preload();

const focusWithoutScroll = (field: HTMLTextAreaElement | null) =>
  field?.focus({ preventScroll: true });

const CHARS_PER_LINE = 72;

function estimatedLines(text: string): number {
  const lines = text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .reduce((sum, line) => sum + Math.ceil(line.length / CHARS_PER_LINE), 0);
  return Math.max(1, lines);
}

function togglesIn(element: HTMLElement | null): HTMLDetailsElement[] {
  return [...(element?.querySelectorAll<HTMLDetailsElement>("[data-markdown-toggle]") ?? [])];
}

type Editing = {
  task: TaskDetail;
  start: EditorStart;
  height: number;
  openToggles: boolean[];
};

export function TaskDetailsSection({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const access = taskFieldAccess(task);
  const canEdit = access.fields;
  const uploads = useTaskUploads();
  const { over, dropProps } = useFileDrop(
    uploads ? (files) => uploads.add(files, "task") : undefined,
  );
  const buttonRef = useRef<HTMLButtonElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const typedWhileLoading = useRef("");
  useEffect(() => {
    if (canEdit) preloadEditor();
  }, [canEdit]);
  const restore = useRef<{ openToggles: boolean[]; returnFocus: boolean } | null>(null);
  useLayoutEffect(() => {
    if (editing || !restore.current) return;
    const { openToggles, returnFocus } = restore.current;
    restore.current = null;
    togglesIn(readerRef.current).forEach((toggle, i) => {
      toggle.open = openToggles[i] === true;
    });
    if (returnFocus) focusFirst(buttonRef.current, document.getElementById(HEADING_ID));
  }, [editing]);

  const open = (start: EditorStart) =>
    setEditing({
      task,
      start,
      height: readerRef.current?.offsetHeight ?? 0,
      openToggles: togglesIn(readerRef.current).map((toggle) => toggle.open),
    });
  const onTextClick = useMemo(
    () =>
      canEdit
        ? onPlainTextClick((start, element) =>
            setEditing({
              task,
              start,
              height: element.offsetHeight,
              openToggles: togglesIn(element).map((toggle) => toggle.open),
            }),
          )
        : undefined,
    [canEdit, task],
  );

  const text = task.description ? (
    <LazySafeMarkdown
      className="max-w-none text-base/6 md:text-sm/6"
      fallbackLines={estimatedLines(task.description)}
    >
      {task.description}
    </LazySafeMarkdown>
  ) : null;
  const reader = canEdit ? (
    text ? (
      <div className="relative">
        <Button
          ref={buttonRef}
          type="button"
          variant="outline"
          size="sm"
          className="absolute end-0 -top-9 z-10 not-focus-visible:sr-only"
          onFocus={preloadEditor}
          onClick={() => open("end")}
          data-task-description-edit=""
        >
          <PencilIcon aria-hidden="true" data-icon="inline-start" />
          {t`Edit description`}
        </Button>
        <div
          ref={readerRef}
          onClick={onTextClick}
          onPointerEnter={preloadEditor}
          className="cursor-text"
          data-task-description=""
        >
          {text}
        </div>
      </div>
    ) : (
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        size="sm"
        className="-ms-2.5 h-6 w-fit text-muted-foreground pointer-coarse:h-11"
        onPointerEnter={preloadEditor}
        onFocus={preloadEditor}
        onClick={() => open("end")}
      >
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
        {t`Add description`}
      </Button>
    )
  ) : text ? (
    <LockedValue reason={access.fieldsLock} block>
      {text}
    </LockedValue>
  ) : null;

  return (
    <section
      aria-labelledby={HEADING_ID}
      className={cn(
        "grid min-w-0 grid-cols-1 gap-2",
        over && "rounded-lg outline-2 outline-offset-4 outline-ring",
      )}
      {...dropProps}
    >
      <h2 id={HEADING_ID} tabIndex={-1} className="sr-only">
        {t`Description`}
      </h2>
      {editing ? (
        <Suspense
          fallback={
            <>
              <textarea
                ref={focusWithoutScroll}
                aria-label={t`Description`}
                className="sr-only"
                onChange={(event) => {
                  typedWhileLoading.current = event.target.value;
                }}
              />
              {reader}
            </>
          }
        >
          <DescriptionEditor
            task={task}
            start={editing.start}
            height={editing.height}
            openToggles={editing.openToggles}
            slot={slot}
            readTyped={() => typedWhileLoading.current}
            onLeave={(leave) => {
              typedWhileLoading.current = "";
              restore.current = leave;
              setEditing(null);
            }}
          />
        </Suspense>
      ) : (
        reader
      )}
      <TaskAttachments
        task={task}
        status={
          canEdit || editing ? (
            <div ref={setSlot} className="flex min-h-7 min-w-0 flex-1 items-center" />
          ) : null
        }
      />
    </section>
  );
}
