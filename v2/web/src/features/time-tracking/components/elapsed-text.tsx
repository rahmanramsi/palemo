// Time displays (K-UX2: Manrope tabular numbers, fixed width so the ticking clock never jitters).
// Screen readers get a minute-precision label instead of the per-second text (no 1 Hz chatter).
import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import { formatClock } from "@/features/time-tracking/lib/elapsed";

/** "1 h 5 min" / "5 min" / "Under 1 min": units always shown, so a duration never reads as a time of day. */
function useDurationText(totalSeconds: number): { text: string; spoken: string } {
  const { t } = useLingui();
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) {
    const text = t`${hours} h ${minutes} min`;
    return { text, spoken: text };
  }
  if (minutes > 0) {
    const text = t`${minutes} min`;
    return { text, spoken: text };
  }
  // One wording, shown and spoken (W-15).
  const under = t`Under 1 min`;
  return { text: under, spoken: under };
}

/** Spoken label of the live clock: one whole ICU string per case (W-18), lowercase mid-sentence. */
function useRunningText(totalSeconds: number): string {
  const { t } = useLingui();
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return t`Running for ${hours} h ${minutes} min`;
  if (minutes > 0) return t`Running for ${minutes} min`;
  return t`Running for under 1 min`;
}

/** Live clock "h:mm:ss" (8ch reserved: up to "12:00:00"). */
export function ElapsedClock({
  seconds,
  className,
}: {
  seconds: number;
  className?: string | undefined;
}) {
  const spoken = useRunningText(seconds);
  return (
    <span className={cn("inline-block w-[8ch] font-numeric tabular-nums", className)}>
      <span aria-hidden="true">{formatClock(seconds)}</span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}

/** Logged duration with units ("12 h 0 min"), never "h:mm" (reads like a time of day). */
export function DurationText({
  seconds,
  className,
}: {
  seconds: number;
  className?: string | undefined;
}) {
  const { text, spoken } = useDurationText(seconds);
  return (
    <span className={cn("font-numeric tabular-nums", className)}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}
