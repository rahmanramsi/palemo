import { useLingui as useLinguiMacro } from "@lingui/react/macro";
import type { LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { panelHeadingClass, panelIconButtonClass } from "@/app/shell/row-class";
import {
  setWorkSectionCollapsed,
  type WorkSectionId,
  type WorkSectionScope,
} from "@/app/shell/section-storage";
import type { RailCurrent } from "@/app/shell/shell-model";
import { ShellLink } from "@/app/shell/shell-link";

export function WorkSectionTitleLink({
  id,
  scope,
  to,
  title,
  current,
  collapsed,
  children,
}: {
  id: WorkSectionId;
  scope: WorkSectionScope;
  to: NonNullable<LinkProps["to"]>;
  title: string;
  current: RailCurrent | null;
  collapsed: boolean;
  children?: ReactNode;
}) {
  const { t } = useLinguiMacro();
  return (
    <div className="flex min-w-0 flex-1 items-center">
      <ShellLink
        to={to}
        current={current}
        className={cn(
          panelHeadingClass,
          "press min-w-0 outline-none hover:text-sidebar-active-foreground focus-visible:outline-2 focus-visible:outline-sidebar-ring data-[status=active]:text-sidebar-active-foreground",
        )}
      >
        <span className="truncate">{title}</span>
        {children}
      </ShellLink>
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-controls={`work-section-${id}`}
        aria-label={collapsed ? t`Expand ${title}` : t`Collapse ${title}`}
        onClick={() => setWorkSectionCollapsed(scope, id, !collapsed)}
        className={cn(
          panelIconButtonClass,
          "opacity-0 group-focus-within/section:opacity-100 group-hover/section:opacity-100 pointer-coarse:opacity-100",
        )}
      >
        <ChevronRightIcon
          aria-hidden="true"
          className={cn(
            "size-3.5 transition-transform duration-150 rtl:-scale-x-100",
            !collapsed && "rotate-90 rtl:scale-x-100",
          )}
        />
      </button>
    </div>
  );
}
