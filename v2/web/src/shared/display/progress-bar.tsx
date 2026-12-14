// Progress bar with a visible text value (UX §7.6: bars, not gauges; color never encodes magnitude).
// `value` is the API's 0..100 percentage; the text uses the shared percent format (Manrope tabular).
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function ProgressBar({
  value,
  label,
  showValue = true,
  stacked = false,
  className,
}: {
  /** 0..100 (clamped for the bar; the text shows the API value). Null = no value yet. */
  value: number | null;
  /** Accessible name, e.g. "Project progress". */
  label: string;
  showValue?: boolean;
  /**
   * The value above a full-width bar: for narrow table columns (≤ 7rem), where bar and value side
   * by side would spill into the next column (F-r4-009).
   */
  stacked?: boolean;
  className?: string;
}) {
  const format = useFormat();
  const width = value === null ? 0 : Math.min(100, Math.max(0, value));
  const text = value === null ? "–" : format.percent(value);
  return (
    <div
      className={cn(
        stacked ? "flex min-w-0 flex-col-reverse gap-1" : "flex min-w-0 items-center gap-2",
        className,
      )}
    >
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(value === null
          ? {}
          : { "aria-valuenow": Math.round(width * 10) / 10, "aria-valuetext": text })}
        // Inline: the bar gives way first (down to 1.5rem), the value never wraps or overflows.
        className={cn(
          "h-2 overflow-hidden rounded-full bg-muted",
          stacked ? "w-full" : "min-w-6 flex-1",
        )}
      >
        <div
          className="h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{ transform: `scaleX(${width / 100})` }}
        />
      </div>
      {showValue ? (
        <span
          aria-hidden="true"
          className={cn(
            "font-numeric shrink-0 text-sm whitespace-nowrap tabular-nums",
            !stacked && "min-w-[6ch] text-right",
          )}
        >
          {text}
        </span>
      ) : null}
    </div>
  );
}
