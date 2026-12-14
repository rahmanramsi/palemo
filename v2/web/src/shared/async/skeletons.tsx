import { Trans } from "@lingui/react/macro";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

// Loading placeholders that reserve the final size (UX §4.4, §6.3): give them the same height as
// the content they stand in for so nothing shifts when data arrives. The pulse is disabled under
// prefers-reduced-motion.

const pulse = "motion-reduce:animate-none";

/** One line of text-sized placeholder. `width` is any CSS width (e.g. "60%", "8rem"). */
export function SkeletonText({
  width = "100%",
  className,
}: {
  width?: string;
  className?: string | undefined;
}) {
  return (
    <Skeleton
      aria-hidden="true"
      className={cn("h-[1lh] max-w-full", pulse, className)}
      style={{ width }}
    />
  );
}

/** A block placeholder of a fixed size (card, chart, avatar). */
export function SkeletonBlock({ className }: { className: string }) {
  return <Skeleton aria-hidden="true" className={cn(pulse, className)} />;
}

/** Stacked card placeholders for mobile lists; `count` defaults to 3, `cardClassName` sets height. */
export function SkeletonCards({
  count = 3,
  cardClassName = "h-24",
}: {
  count?: number;
  cardClassName?: string;
}) {
  return (
    <div className="grid gap-3" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={cn("rounded-xl", pulse, cardClassName)} />
      ))}
    </div>
  );
}

/** Visually hidden "Loading…" status for screen readers, to pair with aria-hidden skeletons. */
export function LoadingStatus({ label }: { label?: string }) {
  return (
    <span role="status" className="sr-only">
      {label ?? <Trans>Loading…</Trans>}
    </span>
  );
}

export const skeletonPulseClass = pulse;
