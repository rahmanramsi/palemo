import type { LucideIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";

export const barActionSizeClass =
  "pointer-coarse:h-11 max-sm:w-9 max-sm:px-0! max-sm:pointer-coarse:w-11";

export const barActionClass = buttonVariants({ className: barActionSizeClass });

export function BarActionLabel({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <>
      <Icon aria-hidden="true" data-icon="inline-start" />
      <span className="max-sm:sr-only">{label}</span>
    </>
  );
}
