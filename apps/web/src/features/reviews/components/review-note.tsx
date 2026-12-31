import { hasOnlyNoteFormats } from "@/features/reviews/components/note-format";
import { ClampedText } from "@/shared/display/clamped-text";
import { LazySafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { cn } from "@/shared/lib/utils";

const lineBreaksAsWritten =
  "[&_:is(p,li:not(:has(>:is(p,ul,ol))))]:whitespace-pre-line [&_:is(p,li:not(:has(>:is(p,ul,ol))))_br]:hidden";
const blankLinesOnlyWhenExpanded =
  "[&_:is(p,ul,ol)]:mt-0 [&_:is(p,ul,ol)]:mb-0! [&:has([aria-expanded=true])_:is(p,ul,ol)+:is(p,ul,ol)]:mt-5";

export function ReviewNote({ text, className }: { text: string; className?: string }) {
  return (
    <div
      data-slot="review-note"
      className={cn("text-sm", lineBreaksAsWritten, blankLinesOnlyWhenExpanded, className)}
    >
      <ClampedText lines={4}>
        {hasOnlyNoteFormats(text) ? (
          <div dir="auto">
            <LazySafeMarkdown
              fallbackLines={1}
              className="text-sm/5 text-inherit md:text-sm/5 [&_:is(ul,ol)]:block [&_li+li]:mt-1"
            >
              {text}
            </LazySafeMarkdown>
          </div>
        ) : (
          text
        )}
      </ClampedText>
    </div>
  );
}
