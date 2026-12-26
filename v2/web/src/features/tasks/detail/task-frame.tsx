import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { TaskBack } from "@/features/tasks/opened-from";
import { PageHeaderLead } from "@/shared/components/page-header-lead";
import { SidePanel, SidePanelToggle, sidePanelColumnsClass } from "@/shared/detail/side-panel";
import { useSidePanel } from "@/shared/detail/side-panel-state";
import { TaskNumber } from "@/shared/display/task-number";
import { cn } from "@/shared/lib/utils";

const PANEL_ID = "task-properties-panel";
const PANEL_STORAGE_KEY = "palemo-task-properties";

export function TaskFrame({
  number,
  title,
  back,
  actions,
  panel,
  children,
}: {
  number: string;
  title: string;
  back: TaskBack | undefined;
  actions: ReactNode;
  panel: ReactNode;
  children: (panelFits: boolean) => ReactNode;
}) {
  const { t } = useLingui();
  const [frameRef, sidePanel] = useSidePanel(PANEL_STORAGE_KEY);
  return (
    <div
      ref={frameRef}
      data-slot="task-frame"
      className={cn(
        "-mx-4 -mt-6 -mb-[calc(var(--shell-bottom-h)+1.5rem)] grid min-w-0 grid-cols-1 md:-mx-[clamp(28px,5vw,72px)] md:-mt-9 md:-mb-16",
        sidePanel.shown && sidePanelColumnsClass,
      )}
    >
      <div className="flex min-h-[calc(100dvh-env(safe-area-inset-top,0px))] min-w-0 flex-col">
        <div
          data-slot="task-top-bar"
          className="sticky top-0 z-30 flex min-h-12 shrink-0 items-center gap-1 border-b bg-background px-4 max-sm:gap-0.5 max-sm:px-2"
        >
          <PageHeaderLead />
          {back ? (
            <Link
              {...back.link}
              {...(back.onClick ? { onClick: back.onClick } : {})}
              activeOptions={{ exact: true }}
              data-slot="detail-breadcrumb"
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className:
                  "min-w-0 shrink-[4] text-muted-foreground max-sm:shrink-0 sm:-ms-2 pointer-coarse:h-11 max-sm:pointer-coarse:w-11",
              })}
            >
              <ArrowLeftIcon
                aria-hidden="true"
                data-icon="inline-start"
                className="rtl:-scale-x-100"
              />
              <span className="max-w-[16ch] truncate max-sm:sr-only">{back.label}</span>
            </Link>
          ) : null}
          <p
            className="flex min-w-0 flex-1 items-baseline gap-1.5 text-sm font-medium max-sm:flex-auto"
            title={title}
          >
            <TaskNumber value={number} className="text-sm max-sm:truncate sm:shrink-0" />
            <span aria-hidden="true" className="truncate max-sm:hidden">
              {title}
            </span>
          </p>
          <div className="flex shrink-0 items-center gap-1 max-sm:min-w-min max-sm:shrink-[9999] max-sm:gap-0">
            {actions}
            <SidePanelToggle state={sidePanel} panelId={PANEL_ID} label={t`Properties`} />
          </div>
        </div>
        <div
          data-task-column=""
          className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-6 sm:px-[clamp(1.5rem,11%,4.625rem)] sm:pt-10"
        >
          {children(sidePanel.fits)}
        </div>
      </div>
      {sidePanel.shown ? (
        <SidePanel id={PANEL_ID} label={t`Properties`}>
          {panel}
        </SidePanel>
      ) : null}
    </div>
  );
}

export function TaskBottomBar({
  slotRef,
  deciding,
  children,
}: {
  slotRef: (element: HTMLElement | null) => void;
  deciding: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      data-detail-bar={deciding ? "decision" : "composer"}
      data-slot="task-bottom-bar"
      className="sticky bottom-0 z-20 mt-auto grid gap-2 bg-background pt-2 pb-2 md:pb-4"
    >
      <div ref={slotRef} className="empty:hidden" />
      {children}
    </div>
  );
}
