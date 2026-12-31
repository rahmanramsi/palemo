import { useLingui } from "@lingui/react/macro";

import { Label } from "@/components/ui/label";
import { NOTES_MAX } from "@/features/reviews/schemas";
import { isBlankMarkdown, markdownLength } from "@/shared/editor/markdown-content";
import { MarkdownEditor } from "@/shared/editor/markdown-editor";
import { isNearLimit, UsedLength } from "@/shared/forms/length-counter";

export function noteOrNull(text: string): string | null {
  return isBlankMarkdown(text) ? null : text.trim();
}

export function isNoteTooLong(text: string): boolean {
  return markdownLength(text) > NOTES_MAX;
}

export function ReviewNoteField({
  id,
  label,
  value,
  required = false,
  missing = false,
  readOnly = false,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  required?: boolean;
  missing?: boolean;
  readOnly?: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useLingui();
  const messageId = `${id}-message`;
  const length = markdownLength(value);
  const isNear = isNearLimit(length, NOTES_MAX);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <MarkdownEditor
        id={id}
        variant="compact"
        size="sm"
        maxLength={NOTES_MAX}
        value={value}
        required={required}
        readOnly={readOnly}
        aria-invalid={missing || undefined}
        aria-describedby={missing || isNear ? messageId : undefined}
        onChange={onChange}
      />
      <p id={messageId} className="min-h-[1lh] text-sm text-muted-foreground">
        {missing ? (
          <span className="text-destructive">{t`Enter notes for the PIC`}</span>
        ) : isNear ? (
          <UsedLength length={length} max={NOTES_MAX} />
        ) : null}
      </p>
    </div>
  );
}
