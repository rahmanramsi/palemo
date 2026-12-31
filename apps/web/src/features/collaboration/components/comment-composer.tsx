import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { ArrowUpIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { isApiError } from "@/api/client";
import { fieldErrorMessage } from "@/api/field-messages";
import { problemMessage } from "@/api/problem-messages";
import { listMentionCandidates } from "@/api/generated/endpoints/tasks/tasks";
import { Button } from "@/components/ui/button";
import type { FileHandler } from "@/shared/editor/files";
import { isBlankMarkdown, markdownLength } from "@/shared/editor/markdown-content";
import { MarkdownEditor, type MentionPerson } from "@/shared/editor/markdown-editor";
import { useFileDrop } from "@/shared/editor/use-file-drop";
import { isNearLimit } from "@/shared/forms/length-counter";
import { cn } from "@/shared/lib/utils";

const CANDIDATE_LIMIT = 8;
const MAX_COMMENT_LENGTH = 4000;

export type ComposerDraft = { text: string; picked: MentionPerson[] };

export function CommentComposer({
  taskId,
  label,
  submitLabel,
  draft,
  onDraftChange,
  onSubmit,
  onCancel,
  autoFocus = false,
  inline = false,
  locked = false,
  onFiles,
  uploads,
}: {
  taskId: string;
  label: string;
  submitLabel: string;
  draft: ComposerDraft;
  onDraftChange: (draft: ComposerDraft) => void;
  onSubmit: (body: string) => Promise<unknown>;
  onCancel?: (() => void) | undefined;
  autoFocus?: boolean;
  inline?: boolean;
  locked?: boolean;
  onFiles?: FileHandler | undefined;
  uploads?: ReactNode;
}) {
  const { over, dropProps } = useFileDrop(onFiles);
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const counterId = `${fieldId}-counter`;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = draft.text;
  const latest = useRef(draft);
  useLayoutEffect(() => {
    latest.current = draft;
  }, [draft]);
  const length = markdownLength(body);
  const tooLong = length > MAX_COMMENT_LENGTH;
  const showsLength = isNearLimit(length, MAX_COMMENT_LENGTH);
  const messageIds = [error ? errorId : "", showsLength ? counterId : ""].filter(Boolean).join(" ");
  const blank = isBlankMarkdown(body);
  const cannotSend = pending || blank || tooLong || locked;

  const change = (next: Partial<ComposerDraft>) => {
    latest.current = { ...latest.current, ...next };
    onDraftChange(latest.current);
  };

  const pick = (person: MentionPerson) => {
    const { picked } = latest.current;
    if (!picked.some((p) => p.id === person.id)) change({ picked: [...picked, person] });
  };

  const submit = async (text: string) => {
    if (pending || locked || isBlankMarkdown(text) || markdownLength(text) > MAX_COMMENT_LENGTH) {
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onSubmit(text);
    } catch (err) {
      const field = isApiError(err) ? err.errors.find((e) => e.field === "body") : undefined;
      setError(i18n._(field ? fieldErrorMessage(field.code) : problemMessage(err)));
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      className="grid grid-cols-[minmax(0,1fr)] gap-2"
      {...dropProps}
      onSubmit={(event) => {
        event.preventDefault();
        void submit(body);
      }}
    >
      {uploads}
      <div className="relative">
        <MarkdownEditor
          variant="compact"
          size="sm"
          aria-label={label}
          aria-invalid={error !== null || undefined}
          aria-describedby={messageIds || undefined}
          autoFocus={autoFocus}
          readOnly={locked || (pending && !inline)}
          maxLength={MAX_COMMENT_LENGTH}
          placeholder={t`Add a comment`}
          className={cn(inline && "bg-card", over && "outline-2 outline-ring")}
          textClassName={
            inline
              ? cn(
                  "max-h-40 min-h-10.5 overflow-y-auto pe-12 md:min-h-18.5 pointer-coarse:pe-14 max-md:focus:min-h-18.5",
                  !blank && "max-md:min-h-18.5",
                )
              : undefined
          }
          value={body}
          onChange={(text) => {
            change({ text });
            if (error) setError(null);
          }}
          mentions={{
            people: draft.picked,
            search: async (query, signal) => {
              const params = { limit: CANDIDATE_LIMIT, ...(query ? { q: query } : {}) };
              return (await listMentionCandidates(taskId, params, { signal })).items;
            },
            onPick: pick,
          }}
          onSubmit={(text) => void submit(text)}
          onEscape={onCancel}
          onFiles={onFiles}
        />
        {inline ? (
          <Button
            type="submit"
            size="icon-sm"
            aria-label={submitLabel}
            aria-disabled={cannotSend || undefined}
            variant={blank || locked ? "secondary" : "default"}
            className="absolute end-2 bottom-2 rounded-full pointer-coarse:end-1 pointer-coarse:bottom-0 pointer-coarse:size-11 pointer-coarse:scale-80 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
          >
            <ArrowUpIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2 empty:hidden">
        {showsLength ? (
          <span
            id={counterId}
            className={cn(
              "me-auto font-numeric text-xs tabular-nums",
              tooLong ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {length}/{MAX_COMMENT_LENGTH}
          </span>
        ) : null}
        {onCancel ? (
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>
            {t`Cancel`}
          </Button>
        ) : null}
        {inline ? null : (
          <Button
            type="submit"
            size="sm"
            aria-disabled={cannotSend || undefined}
            variant={onCancel ? "default" : "secondary"}
          >
            {submitLabel}
          </Button>
        )}
      </div>
    </form>
  );
}
