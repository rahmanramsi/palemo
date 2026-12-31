import { useLingui } from "@lingui/react/macro";
import { cn } from "cn";

import { formatClock } from "@/features/time-tracking/lib/elapsed";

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
  const under = t`Under 1 min`;
  return { text: under, spoken: under };
}

function useRunningText(totalSeconds: number): string {
  const { t } = useLingui();
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return t`Running for ${hours} h ${minutes} min`;
  if (minutes > 0) return t`Running for ${minutes} min`;
  return t`Running for under 1 min`;
}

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
