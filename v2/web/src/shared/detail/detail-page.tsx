import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { Button, buttonVariants } from "@/components/ui/button";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { DetailInfo, type DetailInfoProps } from "@/shared/detail/detail-info";
import { useCopyRecordIdAction } from "@/shared/detail/detail-id";
import {
  useDetailBarHeight,
  useDetailDocumentTitle,
  useKeepFocusAboveBar,
  useTakeOverHeadingFocus,
} from "@/shared/detail/detail-nav";
import { useOriginCrumbs, type OriginDivision } from "@/shared/detail/origin-crumbs";
import { cn } from "@/shared/lib/utils";

export interface DetailCrumb {
  label: string;
  link: LinkOptions;
}

export interface DetailFact {
  label: string;
  value: ReactNode;
}

export type DetailFactEntry = DetailFact | false | null | undefined;

export const detailHeadingClass =
  "w-fit max-w-full text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-[-0.02em] [overflow-wrap:anywhere] scroll-mt-(--shell-header-h)";

export function DetailBreadcrumb({ crumbs, current }: { crumbs: DetailCrumb[]; current: string }) {
  const { t } = useLingui();
  const parent = crumbs.at(-1);
  if (!parent) return null;
  const crumbLink =
    "min-w-0 truncate rounded-sm underline-offset-4 hover:text-foreground hover:underline";
  return (
    <>
      <nav
        aria-label={t`Breadcrumb`}
        data-slot="detail-breadcrumb"
        className="hidden min-w-0 lg:block"
      >
        <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
          {crumbs.map((crumb, i) => (
            <li key={i} className="flex max-w-[24ch] min-w-0 items-center gap-1.5">
              <Link
                {...crumb.link}
                activeOptions={{ exact: true }}
                title={crumb.label}
                className={crumbLink}
              >
                {crumb.label}
              </Link>
              <ChevronRightIcon aria-hidden="true" className="size-3.5 shrink-0 rtl:-scale-x-100" />
            </li>
          ))}
          <li
            className="max-w-[32ch] min-w-0 truncate text-foreground"
            aria-current="page"
            title={current}
          >
            {current}
          </li>
        </ol>
      </nav>
      <Link
        {...parent.link}
        activeOptions={{ exact: true }}
        className={buttonVariants({
          variant: "ghost",
          size: "sm",
          className: "-ms-2 w-fit max-w-full pointer-coarse:h-11 pointer-coarse:px-3 lg:hidden",
        })}
      >
        <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" className="rtl:-scale-x-100" />
        <span className="truncate">{parent.label}</span>
      </Link>
    </>
  );
}

const maxKeyFacts = 5;
const keyFactsShownOnPhone = 3;

export function DetailFacts({
  facts,
  className,
}: {
  facts: readonly DetailFactEntry[];
  className?: string;
}) {
  const { t } = useLingui();
  const [expanded, setExpanded] = useState(false);
  const shown = facts.filter((f): f is DetailFact => Boolean(f)).slice(0, maxKeyFacts);
  if (shown.length === 0) return null;
  const folded = shown.length > keyFactsShownOnPhone;
  return (
    <div className={cn("grid min-w-0 grid-cols-1 gap-2", className)}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        {shown.map((fact, i) => (
          <div
            key={fact.label}
            className={cn(
              "grid min-w-0 content-start gap-0.5",
              i >= keyFactsShownOnPhone && !expanded && "max-md:hidden",
            )}
          >
            <dt className="text-xs font-medium text-muted-foreground">{fact.label}</dt>
            <dd className="min-w-0 text-sm [overflow-wrap:anywhere]">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {folded ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="-ms-2 w-fit pointer-coarse:h-11 md:hidden"
        >
          {expanded ? t`Hide details` : t`Show details`}
        </Button>
      ) : null}
    </div>
  );
}

export interface DetailPageProps {
  title: string;
  module: string;
  crumbs: DetailCrumb[];
  navArea?: string | undefined;
  originDivision?: OriginDivision | undefined;
  status?: ReactNode;
  meta?: ReactNode;
  recordId?: string | undefined;
  primaryAction?: ReactNode;
  stickyPrimaryOnPhone?: boolean;
  metaLinesOnPhone?: 1 | 2;
  overflowActions?: readonly DetailAction[];
  banner?: ReactNode;
  facts?: readonly DetailFactEntry[];
  context?: ReactNode;
  intro?: ReactNode;
  sectionNav?: ReactNode;
  main: ReactNode;
  childList?: ReactNode;
  aside?: ReactNode;
  asideTop?: ReactNode;
  info?: DetailInfoProps | undefined;
  activity?: ReactNode;
  decisionBar?: ReactNode;
  children?: ReactNode;
}

const stickyBar = "z-30 rounded-xl border bg-background p-2 shadow-lg sm:p-3";

export function DetailPage({
  title,
  module,
  crumbs,
  navArea,
  originDivision,
  status,
  meta,
  recordId,
  primaryAction,
  stickyPrimaryOnPhone = false,
  metaLinesOnPhone = 1,
  overflowActions = [],
  banner,
  facts = [],
  context,
  intro,
  sectionNav,
  main,
  childList,
  aside,
  asideTop,
  info,
  activity,
  decisionBar,
  children,
}: DetailPageProps) {
  useDetailDocumentTitle(title, module);
  useSetOwnedNavArea(navArea);
  const shownCrumbs = useOriginCrumbs(crumbs, originDivision);
  useTakeOverHeadingFocus(PAGE_HEADING_ID);
  const copyId = useCopyRecordIdAction(recordId);
  const menuActions = copyId ? [...overflowActions, copyId] : overflowActions;
  const hasActions = Boolean(activity) || Boolean(primaryAction) || menuActions.length > 0;
  const phoneBar = stickyPrimaryOnPhone && Boolean(primaryAction);
  useKeepFocusAboveBar(phoneBar || Boolean(decisionBar));
  useDetailBarHeight(phoneBar || Boolean(decisionBar));
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 md:gap-8">
      <header className="grid min-w-0 grid-cols-1 gap-3">
        <DetailBreadcrumb crumbs={shownCrumbs} current={title} />
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="grid min-w-0 flex-1 basis-48 grid-cols-1 gap-2 sm:basis-80">
            <h1
              id={PAGE_HEADING_ID}
              tabIndex={-1}
              title={title}
              className={cn(detailHeadingClass, "line-clamp-3")}
            >
              {title}
            </h1>
            {status || meta ? (
              <div
                className={cn(
                  "flex min-w-0 flex-wrap content-start items-center gap-x-4 gap-y-2 text-sm text-muted-foreground",
                  metaLinesOnPhone === 2 && "max-sm:min-h-18",
                )}
              >
                {status}
                {meta}
              </div>
            ) : null}
            {context ? <div className="pt-1">{context}</div> : null}
          </div>
          {hasActions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {activity}
              {primaryAction ? (
                <div
                  className={cn(
                    phoneBar &&
                      cn(
                        stickyBar,
                        "max-md:fixed max-md:inset-x-0 max-md:bottom-(--shell-bottom-h) max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:shadow-none",
                        "md:contents",
                      ),
                    !phoneBar && "contents",
                  )}
                  data-slot="detail-primary-action"
                  data-detail-bar={phoneBar ? "phone" : undefined}
                >
                  {primaryAction}
                </div>
              ) : null}
              <DetailOverflowMenu actions={menuActions} />
            </div>
          ) : null}
        </div>
        {banner}
        <DetailFacts facts={facts} className="border-y py-4" />
        {intro}
      </header>
      {sectionNav}
      <DetailBody
        main={main}
        childList={childList}
        aside={aside}
        asideTop={asideTop}
        info={info ? <DetailInfo {...info} /> : null}
      />
      {decisionBar ? (
        <div
          className={cn(
            stickyBar,
            "sticky bottom-[calc(var(--shell-bottom-h)+0.75rem)]",
            "max-md:-mx-4 max-md:bottom-(--shell-bottom-h) max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:shadow-none",
          )}
          data-slot="detail-decision-bar"
          data-detail-bar="decision"
        >
          {decisionBar}
        </div>
      ) : null}
      {phoneBar ? (
        <div aria-hidden="true" className="h-[calc(var(--detail-bar-h,4.5rem)-1.5rem)] md:hidden" />
      ) : null}
      {children}
    </div>
  );
}

export function DetailBody({
  main,
  childList,
  aside,
  asideTop,
  info,
}: {
  main: ReactNode;
  childList?: ReactNode;
  aside?: ReactNode;
  asideTop?: ReactNode;
  info?: ReactNode;
}) {
  const { t } = useLingui();
  const twoColumns = Boolean(aside) || Boolean(asideTop) || Boolean(info);
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-1 gap-8",
        twoColumns &&
          "lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start",
      )}
    >
      <div
        className={cn(
          "grid min-w-0 grid-cols-1 content-start gap-8",
          twoColumns && "lg:col-start-1 lg:row-span-2 lg:row-start-1",
        )}
      >
        {childList}
        {main}
      </div>
      {asideTop ? (
        <div className="grid min-w-0 grid-cols-1 content-start gap-6 lg:col-start-2 lg:row-start-1">
          {asideTop}
        </div>
      ) : null}
      {aside || info ? (
        <aside
          aria-label={t`Side panel`}
          className={cn(
            "grid min-w-0 grid-cols-1 content-start gap-6 lg:col-start-2",
            asideTop ? "lg:row-span-2 lg:row-start-2 lg:-mt-2" : "lg:row-span-3 lg:row-start-1",
          )}
        >
          {aside}
          {info}
        </aside>
      ) : null}
    </div>
  );
}

export function DetailSection({
  id,
  title,
  action,
  children,
  card = false,
  className,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  card?: boolean;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "grid min-w-0 grid-cols-1 content-start gap-3",
        card && "rounded-xl border bg-card p-4",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={id}
          tabIndex={-1}
          className={cn("font-heading font-semibold outline-none", card ? "text-base" : "text-lg")}
        >
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
