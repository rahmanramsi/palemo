import { cn } from "cn";

export function WaitingDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-waiting-dot=""
      className={cn("pointer-events-none absolute size-2.5 rounded-full ring-2", className)}
    />
  );
}
