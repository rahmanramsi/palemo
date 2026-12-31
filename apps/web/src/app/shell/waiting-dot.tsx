import { cn } from "@/shared/lib/utils";

export function WaitingDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-waiting-dot=""
      className={cn("pointer-events-none absolute size-2 rounded-full bg-mark ring-2", className)}
    />
  );
}
