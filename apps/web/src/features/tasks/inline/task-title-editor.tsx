import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { taskFieldAccess, type TextBase } from "@/features/tasks/edit-model";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { useLockText } from "@/features/tasks/inline/inline-trigger";
import { TextConflictNotice } from "@/features/tasks/inline/text-conflict-notice";
import {
  textBaseOf,
  useSaveTaskText,
  useTaskSaving,
} from "@/features/tasks/inline/use-direct-save";
import { TITLE_MAX } from "@/features/tasks/schemas";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { PendingLabel } from "@/shared/async/pending-label";
import { FieldErrorMessage } from "@/shared/forms/field-error-message";
import { cn } from "@/shared/lib/utils";
import { focusFirst } from "@/features/tasks/inline/focus-first";
import { useReportUnsavedText } from "@/shared/overlays/unsaved-text";

export const titleClass =
  "w-full max-w-full text-2xl leading-tight font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]";

function TitleField({
  opened,
  lines,
  onDone,
}: {
  opened: TaskDetail;
  lines: number;
  onDone: (returnFocus: boolean) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const errorId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const saveText = useSaveTaskText(opened.id, "title");
  const saving = useTaskSaving(opened.id);
  const deleted = useTaskDeleted();
  const [base, setBase] = useState<TextBase>(() => textBaseOf(opened, "title"));
  const [conflict, setConflict] = useState<string | null>(null);
  const [text, setText] = useState(base.text);
  const [error, setError] = useState<string | null>(null);
  const typed = text.trim();
  const dirty = typed !== base.text;
  useReportUnsavedText(dirty);

  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  const save = async () => {
    if (saving || deleted) return;
    if (!dirty) return onDone(true);
    if (typed === "") return setError(t`Enter a title`);
    setError(null);
    try {
      const result = await saveText(base, typed);
      if (result.kind === "saved") return onDone(true);
      setBase(result.base);
      setConflict(result.base.text);
    } catch (e) {
      setError(i18n._(problemMessage(e)));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      void save();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onDone(true);
    }
  };

  return (
    <>
      <span className="-mx-[calc(0.625rem+1px)] -my-[calc(0.125rem+1px)] block">
        <Textarea
          ref={ref}
          rows={lines}
          aria-label={t`Title`}
          aria-invalid={error !== null || undefined}
          aria-describedby={error ? errorId : undefined}
          aria-busy={saving || undefined}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={TITLE_MAX}
          readOnly={deleted}
          value={text}
          onChange={(event) => {
            setText(event.target.value.replace(/\s*\n\s*/g, " "));
            if (error) setError(null);
          }}
          onBlur={() => {
            if (!dirty && !saving) onDone(false);
          }}
          onKeyDown={onKeyDown}
          className="block max-h-[calc(3lh+0.25rem+2px)] min-h-0 py-0.5 resize-none tracking-[inherit] [font:inherit]!"
          data-task-title-field=""
        />
      </span>
      {error ? (
        <span className="mt-3 block text-sm font-normal tracking-normal">
          <FieldErrorMessage id={errorId} messages={[error]} />
        </span>
      ) : null}
      {conflict !== null ? (
        <span className="mt-3 block text-sm font-normal tracking-normal">
          <TextConflictNotice>{conflict}</TextConflictNotice>
        </span>
      ) : null}
      {dirty && !deleted ? (
        <span
          className="mt-3 flex flex-wrap items-center justify-end gap-2 font-sans text-sm font-normal tracking-normal"
          data-task-title-actions=""
        >
          <Button type="button" variant="outline" onClick={() => onDone(true)}>
            {t`Cancel`}
          </Button>
          <Button type="button" aria-disabled={saving || undefined} onClick={() => void save()}>
            <PendingLabel pending={saving} pendingLabel={t`Saving…`}>
              {t`Save`}
            </PendingLabel>
          </Button>
        </span>
      ) : null}
    </>
  );
}

function LockedTitle({ task, reason }: { task: TaskDetail; reason: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span />} className="line-clamp-3 [overflow-wrap:anywhere]">
        {task.title}
      </TooltipTrigger>
      <TooltipContent align="start" className="grid gap-0.5 text-start [overflow-wrap:anywhere]">
        <span>{task.title}</span>
        <span>{reason}</span>
      </TooltipContent>
    </Tooltip>
  );
}

export function TaskTitleEditor({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const access = taskFieldAccess(task);
  const lock = useLockText(access.fieldsLock);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<{ task: TaskDetail; lines: number } | null>(null);

  const focusOnClose = useRef(false);
  useLayoutEffect(() => {
    if (editing || !focusOnClose.current) return;
    focusOnClose.current = false;
    focusFirst(buttonRef.current, document.getElementById(PAGE_HEADING_ID));
  }, [editing]);

  const open = () => {
    const button = buttonRef.current;
    const lineHeight = button ? parseFloat(getComputedStyle(button).lineHeight) : 0;
    const lines =
      button && lineHeight > 0
        ? Math.max(1, Math.round(button.getBoundingClientRect().height / lineHeight))
        : 1;
    setEditing({ task, lines });
  };

  if (editing) {
    const field = (
      <TitleField
        opened={editing.task}
        lines={editing.lines}
        onDone={(returnFocus) => {
          focusOnClose.current = returnFocus;
          setEditing(null);
        }}
      />
    );
    return (
      <div className={cn(titleClass, "relative w-full min-w-0 flex-1 font-heading")}>
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="sr-only">
          {task.title}
        </h1>
        {field}
      </div>
    );
  }

  const content = access.fields ? (
    <button
      ref={buttonRef}
      type="button"
      title={task.title}
      aria-description={t`Edit title`}
      onClick={open}
      className="block max-w-full cursor-text rounded-sm text-start hover:bg-muted"
      data-task-title-control=""
    >
      <span className="line-clamp-3 text-balance [overflow-wrap:anywhere]">{task.title}</span>
    </button>
  ) : lock ? (
    <LockedTitle task={task} reason={lock} />
  ) : (
    <span title={task.title} className="line-clamp-3 [overflow-wrap:anywhere]">
      {task.title}
    </span>
  );
  return (
    <h1 id={PAGE_HEADING_ID} tabIndex={-1} className={titleClass}>
      {content}
    </h1>
  );
}
