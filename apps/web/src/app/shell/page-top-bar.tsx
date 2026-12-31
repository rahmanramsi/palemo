import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useLocation, type LinkOptions } from "@tanstack/react-router";
import { ArrowLeftIcon, HouseIcon, MinusIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { ShellLink, type ShellLinkTarget } from "@/app/shell/shell-link";
import { appHomeOf, spaceHomeOf } from "@/app/shell/shell-model";
import { useShellState } from "@/app/shell/shell-state";
import { GoalsTabsRow } from "@/app/shell/strategy/goals-tabs";
import { useCurrentNavItem } from "@/app/shell/use-page-title";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import { SkeletonText } from "@/shared/async/skeletons";
import { PageHeaderLead } from "@/shared/components/page-header-lead";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { useIsMobile } from "@/shared/overlays/use-media-query";

interface TrailStep {
  label: string;
  link: ShellLinkTarget | null;
  pending?: boolean | undefined;
  onClick?: DetailCrumb["onClick"];
}

const targetOf = ({ to, params, search, state, resetScroll }: LinkOptions): ShellLinkTarget =>
  ({
    to,
    ...(params === undefined ? {} : { params }),
    ...(search === undefined ? {} : { search }),
    ...(state === undefined ? {} : { state }),
    ...(resetScroll === undefined ? {} : { resetScroll }),
  }) as ShellLinkTarget;

export function trailOf(steps: readonly TrailStep[], title: string): TrailStep[] {
  return steps.filter(
    (step, index) =>
      step.pending ||
      (step.label !== title && steps.findIndex((other) => other.label === step.label) === index),
  );
}

function useTrail(crumbs: readonly DetailCrumb[], title: string): TrailStep[] {
  const { i18n } = useLinguiRuntime();
  const area = useCurrentNavItem();
  const pathname = useLocation({ select: (location) => location.pathname });
  const steps: TrailStep[] = [];
  if (crumbs.length > 0) {
    steps.push(
      ...crumbs.map((crumb) => ({
        label: crumb.label,
        link: targetOf(crumb.link),
        onClick: crumb.onClick,
        pending: crumb.pending,
      })),
    );
  } else if (area && area.to !== pathname) {
    steps.push({ label: i18n._(area.label), link: { to: area.to } });
  }
  return trailOf(steps, title);
}

function HomeCrumb() {
  const { t } = useLingui();
  const { viewer, space } = useShellState();
  const home = viewer
    ? (space === "console" ? spaceHomeOf(viewer, space) : appHomeOf(viewer))?.to
    : undefined;
  return (
    <BreadcrumbItem className="shrink-0">
      <BreadcrumbLink
        aria-label={t`Home`}
        render={<ShellLink link={{ to: home ?? "/" }} />}
        className="-mx-1.5 grid size-7 place-items-center rounded-md pointer-coarse:size-11"
      >
        <HouseIcon aria-hidden="true" className="size-4" />
      </BreadcrumbLink>
    </BreadcrumbItem>
  );
}

function Separator() {
  return (
    <BreadcrumbSeparator className="shrink-0">
      <MinusIcon />
    </BreadcrumbSeparator>
  );
}

function StepCrumb({ step }: { step: TrailStep }) {
  if (step.pending) {
    return (
      <BreadcrumbItem aria-hidden="true" className="min-w-8 shrink-[9999]">
        <SkeletonText width="9rem" className="h-5" />
      </BreadcrumbItem>
    );
  }
  const label = (
    <span title={step.label} className="truncate">
      {step.label}
    </span>
  );
  return (
    <BreadcrumbItem className="min-w-8 shrink-[9999]">
      {step.link ? (
        <BreadcrumbLink
          render={<ShellLink fromPage link={step.link} onClick={step.onClick} />}
          className="inline-flex h-7 min-w-0 items-center rounded-sm pointer-coarse:h-11"
        >
          {label}
        </BreadcrumbLink>
      ) : (
        label
      )}
    </BreadcrumbItem>
  );
}

export type PageBarHeading = "bar" | "hidden" | "content";

export interface PageTopBarProps {
  title: string;
  heading?: PageBarHeading;
  barTitle?: ReactNode;
  pending?: boolean;
  crumbs?: readonly DetailCrumb[];
  back?: ReactNode;
  help?: ReactNode;
  leading?: ReactNode;
  controls?: ReactNode;
  actions?: ReactNode;
  onHeadingFocus?: (() => void) | undefined;
}

function CurrentPage({
  title,
  heading,
  barTitle,
  pending,
  onHeadingFocus,
}: Required<Pick<PageTopBarProps, "title" | "heading" | "pending">> &
  Pick<PageTopBarProps, "barTitle" | "onHeadingFocus">) {
  if (heading === "content") {
    return (
      barTitle ?? (
        <BreadcrumbPage title={title} className="min-w-0 truncate font-medium">
          {title}
        </BreadcrumbPage>
      )
    );
  }
  const visuallyHidden = pending || heading === "hidden";
  return (
    <>
      <h1
        id={PAGE_HEADING_ID}
        tabIndex={-1}
        title={visuallyHidden ? undefined : title}
        aria-current="page"
        onFocus={pending ? onHeadingFocus : undefined}
        className={
          visuallyHidden
            ? "sr-only"
            : "min-w-0 truncate rounded-sm font-sans text-sm/6 font-medium text-foreground outline-offset-2 max-md:text-base/6"
        }
      >
        {title}
      </h1>
      {pending ? <SkeletonText width="9rem" className="h-5" /> : null}
    </>
  );
}

function trackBarHeight(bar: HTMLElement | null) {
  const scroller = bar?.closest<HTMLElement>("#main");
  if (!bar || !scroller) return;
  const observer = new ResizeObserver(() =>
    scroller.style.setProperty("--page-bar-h", `${bar.offsetHeight}px`),
  );
  observer.observe(bar);
  return () => {
    observer.disconnect();
    scroller.style.removeProperty("--page-bar-h");
  };
}

export function PageTopBar({
  title,
  heading = "bar",
  barTitle,
  pending = false,
  crumbs = [],
  back,
  help,
  leading,
  controls,
  actions,
  onHeadingFocus,
}: PageTopBarProps) {
  const isMobile = useIsMobile();
  const trail = useTrail(crumbs, title);
  const parent = crumbs.at(-1);
  const hasTools = Boolean(controls) || Boolean(actions);
  const titleShown = heading !== "hidden" || pending;
  return (
    <header
      ref={trackBarHeight}
      data-slot="page-top-bar"
      className="@container/bar sticky top-0 z-30 shrink-0 border-b bg-background"
    >
      <div className="flex min-h-12 flex-wrap items-center gap-x-2 px-4 max-md:gap-x-1 max-md:pe-2">
        <div className="flex min-h-12 min-w-0 flex-[1_1_10rem] items-center gap-2 max-md:gap-0.5">
          <PageHeaderLead />
          {back}
          {isMobile && parent ? (
            <ShellLink
              fromPage
              link={targetOf(parent.link)}
              onClick={parent.onClick}
              aria-label={parent.label}
              title={parent.label}
              className={buttonVariants({
                variant: "ghost",
                size: "icon",
                className: "size-11 shrink-0 text-muted-foreground",
              })}
            >
              <ArrowLeftIcon aria-hidden="true" className="rtl:-scale-x-100" />
            </ShellLink>
          ) : null}
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
              {isMobile ? null : (
                <>
                  <HomeCrumb />
                  {trail.map((step, index) => (
                    <Fragment key={step.pending ? index : step.label}>
                      <Separator />
                      <StepCrumb step={step} />
                    </Fragment>
                  ))}
                  {titleShown ? <Separator /> : null}
                </>
              )}
              <BreadcrumbItem className="min-w-12">
                <CurrentPage
                  title={title}
                  heading={heading}
                  barTitle={barTitle}
                  pending={pending}
                  onHeadingFocus={onHeadingFocus}
                />
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          {help}
          {leading}
        </div>
        {hasTools ? (
          <div className="ms-auto flex min-h-12 max-w-full items-center gap-2 max-md:gap-0.5">
            {controls}
            {actions}
          </div>
        ) : null}
      </div>
      <GoalsTabsRow />
    </header>
  );
}
