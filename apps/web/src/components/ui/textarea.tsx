import * as React from "react";
import { cn } from "cn";

const sizes = {
  sm: { rows: 2, className: "min-h-16 max-h-[40dvh]" },
  md: { rows: 4, className: "min-h-24 max-h-[50dvh]" },
} as const;

function Textarea({
  className,
  size,
  rows,
  ...props
}: React.ComponentProps<"textarea"> & { size?: keyof typeof sizes }) {
  const variant = size ? sizes[size] : undefined;
  return (
    <textarea
      data-slot="textarea"
      rows={rows ?? variant?.rows}
      className={cn(
        "flex field-sizing-content min-h-16 w-full max-w-full min-w-0 [overflow-wrap:anywhere] rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors placeholder:text-muted-foreground focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:ring-destructive/40",
        variant?.className,
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
