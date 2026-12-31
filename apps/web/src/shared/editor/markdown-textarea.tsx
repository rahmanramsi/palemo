import { useEffect, useRef } from "react";

import { Textarea } from "@/components/ui/textarea";
import type { TextboxAttributes } from "@/shared/editor/textbox-attributes";
import { takeFiles, type FileHandler } from "@/shared/editor/files";
import { labelsToTokens, tokensToLabels, type MentionPerson } from "@/shared/editor/mention-tokens";
import { cn } from "@/shared/lib/utils";

const noPeople: readonly MentionPerson[] = [];

export function sourceOffset(
  field: HTMLTextAreaElement,
  people: readonly MentionPerson[] = noPeople,
): number {
  return labelsToTokens(field.value.slice(0, field.selectionEnd), people).length;
}

export function MarkdownTextarea({
  value,
  people = noPeople,
  attributes,
  placeholder,
  disabled,
  readOnly,
  focused,
  className,
  onChange,
  onFiles,
}: {
  value: string;
  people?: readonly MentionPerson[] | undefined;
  attributes: TextboxAttributes;
  placeholder: string | undefined;
  disabled: boolean;
  readOnly: boolean;
  focused: boolean;
  className: string;
  onChange: (value: string) => void;
  onFiles: FileHandler | undefined;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const focusAtStart = useRef(focused);
  useEffect(() => {
    const field = ref.current;
    if (!field || !focusAtStart.current) return;
    focusAtStart.current = false;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);
  const { tabindex: _tabindex, ...named } = attributes;
  return (
    <Textarea
      ref={ref}
      {...named}
      rows={1}
      dir="auto"
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      value={tokensToLabels(value, people)}
      onChange={(event) => onChange(labelsToTokens(event.target.value, people))}
      onPaste={(event) => takeFiles(event, event.clipboardData, "paste", onFiles)}
      onDrop={(event) => takeFiles(event, event.dataTransfer, "drop", onFiles)}
      className={cn(
        "block resize-none border-0 bg-transparent disabled:bg-transparent disabled:opacity-100 aria-invalid:ring-0 dark:bg-transparent dark:disabled:bg-transparent",
        className,
      )}
    />
  );
}
