import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import { useHeadingScrolledAway } from "@/features/tasks/detail/use-heading-hidden";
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
  const headingAway = useHeadingScrolledAway();
  const [frameRef, sidePanel] = useSidePanel(PANEL_STORAGE_KEY);
  return (
    <PageFrame
      title={title}
      heading="content"
      width="task"
      bodyClassName="flex flex-col gap-0 pt-6 pb-0 sm:pt-10 md:pb-0"
      frameRef={frameRef}
      crumbs={back ? [back] : []}
      barTitle={
        <p
          className="flex min-w-0 flex-1 items-baseline gap-1.5 text-sm font-medium max-sm:flex-auto"
          title={title}
        >
          <TaskNumber value={number} className="text-sm max-sm:truncate sm:shrink-0" />
          <span
            aria-hidden="true"
            className="w-[35cqi] min-w-0 truncate max-sm:hidden"
            data-task-bar-title=""
          >
            {headingAway ? title : null}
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
      className="sticky bottom-0 z-20 mt-auto grid gap-2 bg-background pt-2 pb-[max(0.5rem,var(--shell-bottom-h))] md:pb-4"
    >
      <div ref={slotRef} className="empty:h-11 md:empty:h-19" />
      {children}
    </div>
  );
}
