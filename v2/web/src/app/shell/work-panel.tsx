import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";
import { Suspense, type ReactNode } from "react";

import { useSession } from "@/app/session";
import { panelHeadingClass } from "@/app/shell/row-class";
import {
  setWorkSectionCollapsed,
  useWorkSectionCollapsed,
  type WorkSectionId,
  type WorkSectionScope,
} from "@/app/shell/section-storage";
import { lazyWithRetry } from "@/shared/lib/lazy";

const WorkPanelBody = lazyWithRetry(() => import("@/app/shell/work-panel-body"));

export function WorkPanel() {
  const { me } = useSession();
  const divisionId = me?.active_division_id;
  if (!me || !divisionId) return null;
  return (
    <Suspense fallback={null}>
      <WorkPanelBody key={divisionId} scope={{ userId: me.user.id, divisionId }} />
    </Suspense>
  );
}

export interface WorkPanelSectionProps {
  id: WorkSectionId;
  scope: WorkSectionScope;
  title: string;
  titleSlot?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export function WorkPanelSection({
  id,
  scope,
  title,
  titleSlot,
  actions,
  children,
}: WorkPanelSectionProps) {
  const collapsed = useWorkSectionCollapsed(scope, id);
  const contentId = `work-section-${id}`;
  return (
    <section aria-label={title} className="group/section grid grid-cols-[minmax(0,1fr)] gap-0.5">
      <div className="flex min-h-8 items-center gap-0.5">
        {titleSlot ?? (
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-controls={contentId}
            onClick={() => setWorkSectionCollapsed(scope, id, !collapsed)}
            className={cn(
              panelHeadingClass,
              "press flex-1 outline-none hover:text-sidebar-active-foreground focus-visible:outline-2 focus-visible:outline-sidebar-ring",
            )}
          >
            <span className="truncate">{title}</span>
            <ChevronRightIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0 opacity-0 transition-transform duration-150 group-focus-within/section:opacity-100 group-hover/section:opacity-100 pointer-coarse:opacity-100 rtl:-scale-x-100",
                !collapsed && "rotate-90 rtl:scale-x-100",
              )}
            />
          </button>
        )}
        {actions ? (
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-100 group-focus-within/section:opacity-100 group-hover/section:opacity-100 pointer-coarse:opacity-100">
            {actions}
          </div>
        ) : null}
      </div>
      <div id={contentId} hidden={collapsed} className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
        {children}
      </div>
    </section>
  );
}
