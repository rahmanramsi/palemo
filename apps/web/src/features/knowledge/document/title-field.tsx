import { useLingui } from "@lingui/react/macro";
import type { Ref } from "react";

import type { DocumentTitle } from "@/features/knowledge/document/use-title";
import { TITLE_MAX } from "@/features/knowledge/schemas";
import { cn } from "@/shared/lib/utils";

const textClass = "text-[2rem]/[1.25] font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]";

export function ReadTitle({ title }: { title: string }) {
  return <h2 className={cn("mb-5", textClass)}>{title}</h2>;
}

export function TitleField({
  ref,
  title,
  phone,
  readOnly,
  onContinue,
}: {
  ref: Ref<HTMLTextAreaElement>;
  title: DocumentTitle;
  phone: boolean;
  readOnly: boolean;
  onContinue: () => void;
}) {
  const { t } = useLingui();
  const look = phone ? "py-2 text-base/6 font-medium [overflow-wrap:anywhere]" : textClass;
  return (
    <div className={cn("grid min-w-0", phone ? "flex-1" : "mb-5")}>
      <span
        aria-hidden="true"
        className={cn("invisible col-start-1 row-start-1 whitespace-pre-wrap", look)}
      >
        {title.text || t`Untitled document`}{" "}
      </span>
      <textarea
        ref={ref}
        rows={1}
        data-slot="document-title"
        aria-label={t`Document title`}
        placeholder={t`Untitled document`}
        autoComplete="off"
        enterKeyHint="next"
        dir="auto"
        maxLength={TITLE_MAX}
        readOnly={readOnly}
        value={title.text}
        className={cn(
          "col-start-1 row-start-1 h-full w-full resize-none overflow-hidden bg-transparent text-foreground outline-none placeholder:text-muted-foreground/60",
          look,
        )}
        onChange={(event) => title.change(event.target.value.replace(/\n+/gu, " "))}
        onBlur={() => void title.leave()}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          const field = event.currentTarget;
          const atEnd =
            field.selectionStart === field.value.length &&
            field.selectionEnd === field.value.length;
          if (event.key === "Enter" || (event.key === "ArrowDown" && atEnd)) {
            event.preventDefault();
            onContinue();
          }
        }}
      />
    </div>
  );
}
