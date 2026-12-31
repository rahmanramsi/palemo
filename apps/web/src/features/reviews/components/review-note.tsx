import { ClampedText } from "@/shared/display/clamped-text";
import { cn } from "@/shared/lib/utils";

export function ReviewNote({ text, className }: { text: string; className?: string }) {
  return (
    <div data-slot="review-note" className={cn("text-sm", className)}>
      <ClampedText lines={4}>{text}</ClampedText>
    </div>
  );
}
