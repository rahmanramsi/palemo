import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useId, useState, type KeyboardEvent } from "react";

import { isApiError } from "@/api/client";
import { fieldErrorMessage } from "@/api/field-messages";
import { problemMessage } from "@/api/problem-messages";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PassageChangedError } from "@/features/knowledge/document/comments/use-document-comments";
import { cn } from "@/shared/lib/utils";
import { isNearLimit, UsedLength } from "@/shared/forms/length-counter";

const MAX_LENGTH = 500;

export function CommentForm({
  label,
  submitLabel,
  autoFocus = true,
  text,
  onTextChange,
  onSubmit,
  onCancel,
  onEscape,
}: {
  label: string;
  submitLabel: string;
  autoFocus?: boolean;
  text: string;
  onTextChange: (text: string) => void;
  onSubmit: (text: string) => Promise<unknown>;
  onCancel: () => void;
  onEscape?: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const errorId = `${useId()}-error`;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const length = [...text.trim()].length;
  const unsendable = length === 0 || length > MAX_LENGTH;
  const unavailable = pending || unsendable;

  const messageOf = (failure: unknown) => {
    if (failure instanceof PassageChangedError) return t`The selected text has changed`;
    const field = isApiError(failure)
      ? failure.errors.find((entry) => entry.field === "text")
      : undefined;
    return i18n._(field ? fieldErrorMessage(field.code) : problemMessage(failure));
  };
  const submit = async () => {
    if (unavailable) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit(text.trim());
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setPending(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    } else if (event.key === "Escape" && onEscape) {
      event.preventDefault();
      event.stopPropagation();
      onEscape();
    }
  };

  return (
    <form
      data-comment-form=""
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Textarea
        size="sm"
        autoFocus={autoFocus}
        aria-label={label}
        aria-invalid={error !== null || length > MAX_LENGTH || undefined}
        aria-describedby={error ? errorId : undefined}
        readOnly={pending}
        value={text}
        onChange={(event) => {
          onTextChange(event.target.value);
          setError(null);
        }}
        onKeyDown={onKeyDown}
      />
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {isNearLimit(length, MAX_LENGTH) ? (
          <span className="me-auto font-numeric text-xs text-muted-foreground tabular-nums">
            <UsedLength length={length} max={MAX_LENGTH} />
          </span>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="pointer-coarse:h-11"
          onClick={onCancel}
        >
          {t`Cancel`}
        </Button>
        <Button
          type="submit"
          size="sm"
          className={cn("pointer-coarse:h-11", unsendable && "opacity-50")}
          aria-disabled={unavailable || undefined}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
