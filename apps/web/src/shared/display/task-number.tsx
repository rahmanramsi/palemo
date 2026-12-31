import { cn } from "@/shared/lib/utils";

export function TaskNumber({ value, className }: { value: string; className?: string }) {
  return (
    <span
      className={cn(
        "font-numeric text-xs font-semibold tracking-tight text-muted-foreground tabular-nums",
        className,
      )}
      data-task-number=""
    >
      {value}
    </span>
  );
}
