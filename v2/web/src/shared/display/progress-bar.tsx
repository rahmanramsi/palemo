import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

export function ProgressBar({
  value,
  label,
  showValue = true,
  stacked = false,
  className,
}: {
  value: number | null;
  label: string;
  showValue?: boolean;
  stacked?: boolean;
  className?: string;
}) {
  const format = useFormat();
  const barPercentClamped = value === null ? 0 : Math.min(100, Math.max(0, value));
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
          : { "aria-valuenow": Math.round(barPercentClamped * 10) / 10, "aria-valuetext": text })}
        className={cn(
          "h-2 overflow-hidden rounded-full bg-muted",
          stacked ? "w-full" : "min-w-6 flex-1",
        )}
      >
        <div
          className="h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{ transform: `scaleX(${barPercentClamped / 100})` }}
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
