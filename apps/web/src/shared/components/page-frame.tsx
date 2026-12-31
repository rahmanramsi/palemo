import type { ReactNode, Ref } from "react";

import { PageTopBar } from "@/app/shell/page-top-bar";
import { useDocumentEntityTitle } from "@/app/shell/use-page-title";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { noteSkeletonHeadingFocus, useTakeOverHeadingFocus } from "@/shared/detail/detail-nav";
import { SidePanel, SidePanelToggle, sidePanelColumnsClass } from "@/shared/detail/side-panel";
import type { SidePanelState } from "@/shared/detail/side-panel-state";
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

type FrameTitle =
  { heading?: "bar" | "hidden"; barTitle?: never } | { heading: "content"; barTitle?: ReactNode };

export type PageFrameProps = FrameTitle & {
  title: string;
  pending?: boolean;
  documentTitle?: string | undefined;
  crumbs?: readonly DetailCrumb[];
  help?: ReactNode;
  leading?: ReactNode;
  controls?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  panel?: PagePanel | undefined;
  frameRef?: Ref<HTMLDivElement>;
  body?: "page" | "fill";
  width?: keyof typeof bodyWidths;
  bodyClassName?: string;
  children: ReactNode;
  after?: ReactNode;
};

function trackHeadHeight(head: HTMLElement | null) {
  const frame = head?.parentElement;
  if (!head || !frame) return;
  const update = () =>
    frame.style.setProperty("--page-head-h", `${head.getBoundingClientRect().height}px`);
  update();
  const observer = new ResizeObserver(update);
  observer.observe(head);
  return () => observer.disconnect();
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
  crumbs = [],
  help,
  leading,
  controls,
  actions,
  tabs,
  panel,
  frameRef,
  body = "page",
  width = "full",
  bodyClassName,
  children,
  after,
}: PageFrameProps) {
  useDocumentEntityTitle(documentTitle);
  const fill = body === "fill";
  const frameHeightClass = fill ? "h-(--page-h) overflow-hidden" : "min-h-(--page-h)";
  const toggle = panel?.state.fits ? (
    <SidePanelToggle state={panel.state} panelId={panel.id} label={panel.label} />
  ) : null;
  const bar = (
    <PageTopBar
      title={title}
      heading={heading}
      barTitle={barTitle}
      pending={pending}
      crumbs={crumbs}
      help={help}
      leading={leading}
      controls={
        controls || toggle ? (
          <>
            {controls}
            {toggle}
          </>
        ) : null
      }
      actions={actions}
      onHeadingFocus={noteSkeletonHeadingFocus}
    />
  );
  const content = (
    <div
      data-slot="page-body"
      className={cn(
        fill
          ? "flex min-h-0 min-w-0 flex-1 flex-col"
          : cn(
              "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pt-4 pb-[calc(var(--shell-bottom-h)+1.5rem)] md:pb-16",
              bodyWidths[width],
            ),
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
      {...(tabs
        ? { className: "top-(--page-head-h) h-[calc(var(--page-h)-var(--page-head-h))]" }
        : {})}
    >
      {panel.content}
    </SidePanel>
  ) : null;
  const focus = pending ? null : <TakeOverHeadingFocus />;
  if (tabs) {
    const tabsStayInView = !panel || panel.state.fits;
    return (
      <div
        ref={frameRef}
        data-slot="page-frame"
        data-fill={fill || undefined}
        className={cn("flex min-w-0 flex-col", frameHeightClass)}
      >
        <div
          ref={trackHeadHeight}
          className={tabsStayInView ? "sticky top-0 z-30 shrink-0 bg-background" : "contents"}
        >
          {bar}
          {tabs}
        </div>
        <div
          className={cn(
            "grid flex-1 grid-cols-1",
            fill && "min-h-0 grid-rows-[minmax(0,1fr)]",
            side && sidePanelColumnsClass,
          )}
        >
          {content}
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
      data-fill={fill || undefined}
      className={cn("grid min-w-0 grid-cols-1", side && sidePanelColumnsClass)}
    >
      <div className={cn("flex min-w-0 flex-col", frameHeightClass)}>
        {bar}
        {content}
      </div>
      {side}
      {focus}
      {after}
    </div>
  );
}
