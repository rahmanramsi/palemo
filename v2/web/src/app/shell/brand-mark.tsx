import { cn } from "cn";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg bg-brand bg-(image:--brand-gradient) font-heading text-base font-bold text-primary-foreground",
        className,
      )}
    >
      P
    </span>
  );
}
