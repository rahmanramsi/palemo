import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { isApiError } from "@/api/client";
import { fieldErrorMessage } from "@/api/field-messages";
import { problemMessage } from "@/api/problem-messages";
import { useListMentionCandidates } from "@/api/generated/endpoints/tasks/tasks";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  activeMentionQuery,
  draftToBody,
  insertMention,
  MAX_COMMENT_LENGTH,
  type MentionPerson,
  type MentionQuery,
} from "@/features/collaboration/mentions";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { cn } from "@/shared/lib/utils";

const CANDIDATE_LIMIT = 8;
const MENTION_DEBOUNCE_MS = 200;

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
}: {
  taskId: string;
  label: string;
  submitLabel: string;
  draft: ComposerDraft;
  onDraftChange: (draft: ComposerDraft) => void;
  onSubmit: (body: string) => Promise<unknown>;
  onCancel?: (() => void) | undefined;
  autoFocus?: boolean;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const id = useId();
  const listId = `${id}-mentions`;
  const errorId = `${id}-error`;
  const ref = useRef<HTMLTextAreaElement>(null);
  const caretAfterRender = useRef<number | null>(null);
  const [mention, setMention] = useState<MentionQuery | null>(null);
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useDebouncedValue(mention?.query.trim() ?? "", MENTION_DEBOUNCE_MS);
  const candidates = useListMentionCandidates(
    taskId,
    { limit: CANDIDATE_LIMIT, ...(query ? { q: query } : {}) },
    { query: { enabled: mention !== null, staleTime: 30_000 } },
  );
  const options = mention ? (candidates.data?.items ?? []) : [];
  const open = mention !== null && options.length > 0;
  const length = draft.text.length;
  const tooLong = length > MAX_COMMENT_LENGTH;
  const blank = draft.text.trim() === "";

  const syncMention = (text: string, caret: number) => {
    const next = activeMentionQuery(text, caret);
    setMention(next);
    if (next?.query !== mention?.query) setActive(0);
  };

  const pick = (person: MentionPerson) => {
    const el = ref.current;
    if (!el || !mention) return;
    const next = insertMention(draft.text, mention, el.selectionStart, person);
    const picked = draft.picked.some((p) => p.id === person.id)
      ? draft.picked
      : [...draft.picked, { id: person.id, name: person.name }];
    caretAfterRender.current = next.caret;
    onDraftChange({ text: next.text, picked });
    setMention(null);
  };

  useLayoutEffect(() => {
    const caret = caretAfterRender.current;
    const el = ref.current;
    if (caret === null || !el) return;
    caretAfterRender.current = null;
    el.focus();
    el.setSelectionRange(caret, caret);
  }, [draft.text]);

  const submit = async () => {
    if (pending || blank || tooLong) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit(draftToBody(draft.text, draft.picked));
    } catch (err) {
      const field = isApiError(err) ? err.errors.find((e) => e.field === "body") : undefined;
      setError(i18n._(field ? fieldErrorMessage(field.code) : problemMessage(err)));
    } finally {
      setPending(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((i) => (i + step + options.length) % options.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        const person = options[active];
        if (person) {
          event.preventDefault();
          pick(person);
          return;
        }
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setMention(null);
        return;
      }
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
    if (event.key === "Escape" && onCancel) {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  const activeOption = open ? options[active] : undefined;
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="relative">
        <Textarea
          ref={ref}
          size="sm"
          role="combobox"
          aria-label={label}
          aria-multiline="true"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeOption ? `${listId}-${activeOption.id}` : undefined}
          aria-invalid={error !== null || tooLong || undefined}
          aria-describedby={error ? errorId : undefined}
          autoFocus={autoFocus}
          value={draft.text}
          placeholder={t`Add a comment`}
          onChange={(event) => {
            onDraftChange({ ...draft, text: event.target.value });
            syncMention(event.target.value, event.target.selectionStart);
            if (error) setError(null);
          }}
          onSelect={(event) =>
            syncMention(event.currentTarget.value, event.currentTarget.selectionStart)
          }
          onBlur={() => setMention(null)}
          onKeyDown={onKeyDown}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label={t`People`}
          hidden={!open}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {options.map((person, index) => (
            <li
              key={person.id}
              id={`${listId}-${person.id}`}
              role="option"
              aria-selected={index === active}
              className={cn(
                "cursor-default truncate rounded-md px-2 py-1.5 text-sm",
                index === active && "bg-accent text-accent-foreground",
              )}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(person);
              }}
              onMouseEnter={() => setActive(index)}
            >
              {person.name}
            </li>
          ))}
        </ul>
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {length > MAX_COMMENT_LENGTH * 0.8 ? (
          <span
            className={cn(
              "me-auto font-numeric text-xs tabular-nums",
              tooLong ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {length}/{MAX_COMMENT_LENGTH}
          </span>
        ) : null}
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t`Cancel`}
          </Button>
        ) : null}
        <Button
          type="submit"
          size="sm"
          aria-disabled={pending || blank || tooLong || undefined}
          variant={onCancel ? "default" : "secondary"}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
