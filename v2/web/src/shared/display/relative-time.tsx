// Relative time with the exact time one tap, click, hover or keypress away (W-12, UX §10): a
// focusable trigger opens a small popover with the date-time in the organization zone. A `title`
// attribute alone can't be opened by touch or keyboard.
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";

import { PopoverContent } from "@/components/ui/popover";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function RelativeTime({ timestamp, className }: { timestamp: string; className?: string }) {
  const format = useFormat();
  const exact = format.dateTime(timestamp, { zoneName: true });
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        openOnHover
        delay={300}
        // Inline text, no box change on open: the popup is portalled (no layout shift).
        className={cn(
          "inline-flex min-h-6 cursor-default items-center rounded-sm whitespace-nowrap underline decoration-dotted underline-offset-4",
          className,
        )}
        aria-label={`${format.relative(timestamp)}, ${exact}`}
      >
        <time dateTime={timestamp}>{format.relative(timestamp)}</time>
      </PopoverPrimitive.Trigger>
      <PopoverContent side="top" className="w-auto p-2 text-xs">
        <span className="font-numeric tabular-nums">{exact}</span>
      </PopoverContent>
    </PopoverPrimitive.Root>
  );
}
