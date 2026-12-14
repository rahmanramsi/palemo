import { cn } from "cn";

/** 36px brand mark: tone primary, or the brand gradient on gradient presets (F9). */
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
