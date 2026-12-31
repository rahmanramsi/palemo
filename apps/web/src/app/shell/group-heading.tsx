import { useLingui } from "@lingui/react/macro";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { CollapsibleTrigger } from "@/components/ui/collapsible";
import { SidebarGroupLabel } from "@/components/ui/sidebar";
import { ShellLink, type ShellLinkTarget } from "@/app/shell/shell-link";
import { cn } from "@/shared/lib/utils";

export const groupActionClass =
  "press grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring pointer-coarse:size-11 [&>svg]:size-4";

export function GroupHeading({
  title,
  link,
  current = false,
  open,
  children,
}: {
  title: string;
  link?: ShellLinkTarget;
  current?: boolean;
  open: boolean;
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const labelClass = "min-w-0 flex-1 text-muted-foreground pointer-coarse:h-11";
  return (
    <div className="flex items-center">
      {link ? (
        <SidebarGroupLabel
          render={<ShellLink link={link} current={current ? "page" : null} />}
          className={cn(
            labelClass,
            "hover:text-sidebar-accent-foreground aria-[current=page]:text-foreground",
          )}
        >
          <span className="truncate">{title}</span>
        </SidebarGroupLabel>
      ) : (
        <SidebarGroupLabel className={labelClass}>
          <span className="truncate">{title}</span>
        </SidebarGroupLabel>
      )}
      {children}
      <CollapsibleTrigger
        className={groupActionClass}
        aria-label={open ? t`Collapse ${title}` : t`Expand ${title}`}
      >
        <ChevronRightIcon
          aria-hidden="true"
          className={cn("rtl:-scale-x-100", open && "rotate-90 rtl:scale-x-100")}
        />
      </CollapsibleTrigger>
    </div>
  );
}
