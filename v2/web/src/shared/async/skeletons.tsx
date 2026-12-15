import { Trans } from "@lingui/react/macro";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

const pulse = "motion-reduce:animate-none";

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

export function SkeletonBlock({ className }: { className: string }) {
  return <Skeleton aria-hidden="true" className={cn(pulse, className)} />;
}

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

export function LoadingStatus({ label }: { label?: string }) {
  return (
    <span role="status" className="sr-only">
      {label ?? <Trans>Loading…</Trans>}
    </span>
  );
}

export const skeletonPulseClass = pulse;
