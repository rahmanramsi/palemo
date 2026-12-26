import type { ReactNode, Ref } from "react";

import { useDocumentEntityTitle } from "@/app/shell/use-page-title";
import { SkeletonText } from "@/shared/async/skeletons";
import { PageHeaderLead } from "@/shared/components/page-header-lead";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { noteSkeletonHeadingFocus, useTakeOverHeadingFocus } from "@/shared/detail/detail-nav";
import { SidePanel, SidePanelToggle, sidePanelColumnsClass } from "@/shared/detail/side-panel";
import type { SidePanelState } from "@/shared/detail/side-panel-state";
import { TopBarCrumbs } from "@/shared/detail/top-bar-crumbs";
import { cn } from "@/shared/lib/utils";

export interface PagePanel {
  id: string;
  label: string;
  state: SidePanelState;
  content: ReactNode;
}

const bodyWidths = {
  full: "",
  form: "*:max-w-3xl",
  column: "mx-auto w-full max-w-6xl",
  task: "mx-auto w-full max-w-3xl sm:px-[clamp(1.5rem,11%,4.625rem)] pointer-fine:ps-[clamp(3.75rem,11%,4.625rem)]",
} as const;

const minHeightClass = "min-h-[calc(100dvh-env(safe-area-inset-top,0px))]";
const headHeightClass =
  "[--page-head-h:3rem] data-tabs:[--page-head-h:5.5rem] pointer-coarse:data-tabs:[--page-head-h:5.75rem]";
const barTitleClass =
  "line-clamp-2 min-w-0 text-sm/5 font-semibold [overflow-wrap:anywhere] sm:line-clamp-1 sm:text-base";

type FrameTitle =
  { heading?: "bar" | "hidden"; barTitle?: never } | { heading: "content"; barTitle?: ReactNode };

export type PageFrameProps = FrameTitle & {
  title: string;
  pending?: boolean;
  documentTitle?: string | undefined;
  back?: ReactNode;
  crumbs?: readonly DetailCrumb[];
  help?: ReactNode;
  leading?: ReactNode;
  controls?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  panel?: PagePanel | undefined;
  frameRef?: Ref<HTMLDivElement>;
  width?: keyof typeof bodyWidths;
  bodyClassName?: string;
  children: ReactNode;
  after?: ReactNode;
};

function BarTitle({
  title,
  heading,
  barTitle,
  pending,
}: {
  title: string;
  heading: "bar" | "hidden" | "content";
  barTitle: ReactNode;
  pending: boolean;
}) {
  if (heading === "content") {
    return (
      barTitle ?? (
        <p
          aria-hidden="true"
          title={title}
          className="min-w-0 shrink-[99] truncate text-sm font-medium"
        >
          {title}
        </p>
      )
    );
  }
  if (pending || heading === "hidden") {
    return (
      <>
        <h1
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          className="sr-only"
          onFocus={pending ? noteSkeletonHeadingFocus : undefined}
        >
          {title}
        </h1>
        {pending ? <SkeletonText width="9rem" className="h-5" /> : null}
      </>
    );
  }
  return (
    <h1 id={PAGE_HEADING_ID} tabIndex={-1} title={title} className={barTitleClass}>
      {title}
    </h1>
  );
}

function TakeOverHeadingFocus() {
  useTakeOverHeadingFocus(PAGE_HEADING_ID);
  return null;
}

export function PageFrame({
  title,
  heading = "bar",
  barTitle,
  pending = false,
  documentTitle,
  back,
  crumbs = [],
  help,
  leading,
  controls,
  actions,
  tabs,
  panel,
  frameRef,
  width = "full",
  bodyClassName,
  children,
  after,
}: PageFrameProps) {
  useDocumentEntityTitle(documentTitle);
  const bar = (
    <div
      data-slot="page-top-bar"
      className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4 max-sm:gap-1 max-sm:pe-2"
    >
      <PageHeaderLead />
      {back}
      <TopBarCrumbs crumbs={crumbs} current={title} />
      <BarTitle title={title} heading={heading} barTitle={barTitle} pending={pending} />
      {help}
      {leading}
      <div className="ms-auto flex shrink-0 items-center gap-2 max-sm:gap-0.5">
        {controls}
        {panel ? (
          <SidePanelToggle state={panel.state} panelId={panel.id} label={panel.label} />
        ) : null}
        {actions}
      </div>
    </div>
  );
  const body = (
    <div
      data-slot="page-body"
      className={cn(
        "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pt-4 pb-[calc(var(--shell-bottom-h)+1.5rem)] md:pb-16",
        bodyWidths[width],
        bodyClassName,
      )}
    >
      {children}
    </div>
  );
  const side = panel?.state.shown ? (
    <SidePanel
      id={panel.id}
      label={panel.label}
      {...(tabs ? { className: "top-(--page-head-h) h-[calc(100dvh-var(--page-head-h))]" } : {})}
    >
      {panel.content}
    </SidePanel>
  ) : null;
  const focus = pending ? null : <TakeOverHeadingFocus />;
  if (tabs) {
    return (
      <div
        ref={frameRef}
        data-slot="page-frame"
        data-tabs=""
        className={cn("flex min-w-0 flex-col", minHeightClass, headHeightClass)}
      >
        {bar}
        <div className={cn("bg-background", (!panel || panel.state.fits) && "sticky top-12 z-20")}>
          {tabs}
        </div>
        <div className={cn("grid flex-1 grid-cols-1", side && sidePanelColumnsClass)}>
          {body}
          {side}
        </div>
        {focus}
        {after}
      </div>
    );
  }
  return (
    <div
      ref={frameRef}
      data-slot="page-frame"
      className={cn("grid min-w-0 grid-cols-1", headHeightClass, side && sidePanelColumnsClass)}
    >
      <div className={cn("flex min-w-0 flex-col", minHeightClass)}>
        {bar}
        {body}
      </div>
      {side}
      {focus}
      {after}
    </div>
  );
}
