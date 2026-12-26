import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { TaskBack } from "@/features/tasks/opened-from";
import { PageFrame } from "@/shared/components/page-frame";
import { useSidePanel } from "@/shared/detail/side-panel-state";
import { TaskNumber } from "@/shared/display/task-number";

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
    <PageFrame
      title={title}
      heading="content"
      width="task"
      bodyClassName="flex flex-col gap-0 pt-6 pb-0 sm:pt-10 md:pb-0"
      frameRef={frameRef}
      back={
        back ? (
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
        ) : null
      }
      barTitle={
        <p
          className="flex min-w-0 flex-1 items-baseline gap-1.5 text-sm font-medium max-sm:flex-auto"
          title={title}
        >
          <TaskNumber value={number} className="text-sm max-sm:truncate sm:shrink-0" />
          <span aria-hidden="true" className="truncate max-sm:hidden">
            {title}
          </span>
        </p>
      }
      actions={actions}
      panel={{ id: PANEL_ID, label: t`Properties`, state: sidePanel, content: panel }}
    >
      {children(sidePanel.fits)}
    </PageFrame>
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
