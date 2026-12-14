// The one state banner of a detail (D-27): closed / cancelled / read-only, with who and when when
// known. Never repeats the status badge alone; never stacked.
import { LockIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function DetailBanner({
  icon: Icon = LockIcon,
  children,
}: {
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}
