import { LockIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function DetailBanner({
  icon: Icon = LockIcon,
  action,
  children,
}: {
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  if (action) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span>
        <span className="-my-1 shrink-0">{action}</span>
      </div>
    );
  }
  return (
    <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </p>
  );
}
