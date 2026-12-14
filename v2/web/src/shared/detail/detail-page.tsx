// The one detail frame (UX §18, D-29): header (breadcrumb or parent link, title, status, meta, one
// primary action + "More"), state banner, key facts, main column + aside. Used by every detail
// route; sheets use DetailSummary (detail-summary.tsx) instead (no page header in a sheet, D-1).
import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { Button, buttonVariants } from "@/components/ui/button";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { DetailRecordId } from "@/shared/detail/detail-id";
import {
  useDetailBarHeight,
  useDetailDocumentTitle,
  useKeepFocusAboveBar,
  useTakeOverHeadingFocus,
} from "@/shared/detail/detail-nav";
import { cn } from "@/shared/lib/utils";

export interface DetailCrumb {
  label: string;
  link: LinkOptions;
}

export interface DetailFact {
  label: string;
  value: ReactNode;
}

/** A fact, or `false`/`null`/`undefined` for an empty optional one (left out of the strip). */
export type DetailFactEntry = DetailFact | false | null | undefined;

export const detailHeadingClass =
  "w-fit max-w-full text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-bold tracking-[-0.02em] [overflow-wrap:anywhere] scroll-mt-(--shell-header-h)";

/**
 * Hierarchy, not history (D-19): from lg a breadcrumb ending in the record (`aria-current`), below
 * lg one link to the parent (the last crumb). Never both visible.
 */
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
          <li className="max-w-[32ch] min-w-0 truncate text-foreground" aria-current="page">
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

/**
 * Key facts as a `<dl>` (D-2): at most 5 label–value pairs in priority order. Phones show the
 * first 3; "Show more details" reveals the rest (D-22).
 */
export function DetailFacts({
  facts,
  className,
}: {
  facts: readonly DetailFactEntry[];
  className?: string;
}) {
  const { t } = useLingui();
  const [expanded, setExpanded] = useState(false);
  // Empty optional facts are passed as `false`/`null` and folded away (D-3, F-r3-064).
  const shown = facts.filter((f): f is DetailFact => Boolean(f)).slice(0, 5);
  if (shown.length === 0) return null;
  const folded = shown.length > 3;
  return (
    <div className={cn("grid min-w-0 grid-cols-1 gap-2", className)}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        {shown.map((fact, i) => (
          <div
            key={fact.label}
            className={cn(
              "grid min-w-0 content-start gap-0.5",
              i >= 3 && !expanded && "max-md:hidden",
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
  /** Record name: the <h1>, the last breadcrumb item and the document title. */
  title: string;
  /** Module name for the document title ("<title> – <module> – Palemo"), e.g. "Projects". */
  module: string;
  /** Ancestors by hierarchy, outermost first (D-19). */
  crumbs: DetailCrumb[];
  /** href of the nav entry that owns this record when the URL itself matches none (IA-13). */
  navArea?: string | undefined;
  status?: ReactNode;
  /** Owner, … next to the status (D-1). */
  meta?: ReactNode;
  /** The record's id: shown last in the status line with a copy button (D-1). */
  recordId?: string | undefined;
  /** The one business action (a text button, filled). */
  primaryAction?: ReactNode;
  /** Phones: the primary action sits in a bar above the bottom nav (D-23). */
  stickyPrimaryOnPhone?: boolean;
  /**
   * Lines the status/meta line takes below sm when parts of it arrive later (a division or owner
   * name from another request): reserved, so the facts don't move (D-25, F-r8-010). Pass the
   * same value to the skeleton (`metaLinesOnPhone`).
   */
  metaLinesOnPhone?: 1 | 2;
  overflowActions?: readonly DetailAction[];
  /** Closed / cancelled / read-only: who, when, why (D-27). One banner at most. */
  banner?: ReactNode;
  facts?: readonly DetailFactEntry[];
  /**
   * A context selector that picks which object the page shows (e.g. a division switcher for users
   * with several divisions): in the title block under the title and its status line, so it reads
   * as the title's control and not as a fact or field of the object, and the <h1> starts the header
   * like every other page (F-r5-037, F-r7-046). Reserve its size while it loads.
   */
  context?: ReactNode;
  /**
   * What describes the object on every sibling page (e.g. a division's switcher, vision and
   * mission): in the header under the facts, above the section nav, so it never reads as the
   * content of one sibling page (IA-36, F-r4-020). Also the record's daily quick control below lg
   * (the task timer's Start/Stop, F-r7-015), so it is reachable without scrolling past main.
   */
  intro?: ReactNode;
  /** Links between sibling pages of one object (IA-36, e.g. the division's Objectives · Members ·
   * Teams): under the header, above main. */
  sectionNav?: ReactNode;
  main: ReactNode;
  /**
   * The main child list (a project's tasks, an objective's KPIs): first in the main column, beside
   * the aside from lg (D-4, F-r4-012), above `main`. Its table must fit the column: DataTable
   * `cardsBelow="container"` shows cards while the column is narrower than the table.
   */
  childList?: ReactNode;
  aside?: ReactNode;
  /**
   * A quick task panel (the task timer): first in the aside from lg; below lg after the main
   * column, so the record's own content comes first (IA-30, F-r5-033).
   */
  asideTop?: ReactNode;
  /**
   * The record's Activity section (RecordActivitySlot): last in the DOM, after the aside. It loads
   * lazily with no reserved height, so nothing may follow it below lg: the aside never moves when
   * it arrives (CLS). From lg it sits in the first column under main, beside the aside.
   */
  activity?: ReactNode;
  /** Final decision bar of the review page only (D-11): sticky at the bottom on every width. */
  decisionBar?: ReactNode;
  /** Dialogs and sheets of the page (rendered after the layout). */
  children?: ReactNode;
}

// Compact on phones (p-2: one 44 px row + 16 px, F-r4-018), roomier from sm. Opaque: content it
// covers before the user scrolls (a field's helper text) must not show through as faint text
// (F-r8-034); focused fields are scrolled above it (useKeepFocusAboveBar).
const stickyBar = "z-30 rounded-xl border bg-background p-2 shadow-lg sm:p-3";

export function DetailPage({
  title,
  module,
  crumbs,
  navArea,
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
  activity,
  decisionBar,
  children,
}: DetailPageProps) {
  useDetailDocumentTitle(title, module);
  useSetOwnedNavArea(navArea);
  useTakeOverHeadingFocus(PAGE_HEADING_ID);
  const hasActions = Boolean(primaryAction) || overflowActions.length > 0;
  const phoneBar = stickyPrimaryOnPhone && Boolean(primaryAction);
  useKeepFocusAboveBar(phoneBar || Boolean(decisionBar));
  useDetailBarHeight(phoneBar || Boolean(decisionBar));
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 md:gap-8">
      <header className="grid min-w-0 grid-cols-1 gap-3">
        <DetailBreadcrumb crumbs={crumbs} current={title} />
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="grid min-w-0 flex-1 basis-48 grid-cols-1 gap-2 sm:basis-80">
            <h1 id={PAGE_HEADING_ID} tabIndex={-1} className={detailHeadingClass}>
              {title}
            </h1>
            {status || meta || recordId ? (
              <div
                className={cn(
                  "flex min-w-0 flex-wrap content-start items-center gap-x-4 gap-y-2 text-sm text-muted-foreground",
                  // Two lines of the skeleton's meta below sm (h-8 each, gap-y-2).
                  metaLinesOnPhone === 2 && "max-sm:min-h-18",
                )}
              >
                {status}
                {meta}
                {recordId ? <DetailRecordId id={recordId} /> : null}
              </div>
            ) : null}
            {context ? <div className="pt-1">{context}</div> : null}
          </div>
          {hasActions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {primaryAction ? (
                <div
                  className={cn(
                    phoneBar &&
                      cn(
                        stickyBar,
                        // Docked on the bottom nav (+ the timer strip while it runs), F-r5-035.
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
              <DetailOverflowMenu actions={overflowActions} />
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
        activity={activity}
      />
      {decisionBar ? (
        <div
          className={cn(
            stickyBar,
            "sticky bottom-[calc(var(--shell-bottom-h)+0.75rem)]",
            // Phones: docked on the bottom nav, full width (no gap for content to show through).
            "max-md:-mx-4 max-md:bottom-(--shell-bottom-h) max-md:rounded-none max-md:border-x-0 max-md:border-b-0 max-md:shadow-none",
          )}
          data-slot="detail-decision-bar"
          data-detail-bar="decision"
        >
          {decisionBar}
        </div>
      ) : null}
      {/* Room for the fixed phone bar (its measured height minus the grid gap, F-r3-030, F-r5-035)
          so it never covers the end of the page; focused fields are kept clear by the scroll
          padding and useKeepFocusAboveBar. */}
      {phoneBar ? (
        <div aria-hidden="true" className="h-[calc(var(--detail-bar-h,4.5rem)-1.5rem)] md:hidden" />
      ) : null}
      {children}
    </div>
  );
}

/**
 * Main column + aside from lg (D-3); the aside folds below main on smaller screens (D-22). The
 * child list opens the main column (D-4: the daily work right under the header). Exported for
 * frames that render the body while their record is still loading.
 */
export function DetailBody({
  main,
  childList,
  aside,
  asideTop,
  activity,
}: {
  main: ReactNode;
  childList?: ReactNode;
  aside?: ReactNode;
  asideTop?: ReactNode;
  activity?: ReactNode;
}) {
  const { t } = useLingui();
  const twoColumns = Boolean(aside) || Boolean(asideTop);
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-1 gap-8",
        twoColumns &&
          "lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start",
      )}
    >
      {/* Below lg: main, asideTop, aside, activity (IA-30, F-r5-033). From lg: main spans the
          first two rows of the first column and activity takes the third (a flexible row that
          absorbs a taller aside, so activity follows main directly); asideTop and aside stack in
          the second column over all rows (the same 1.5rem gap as inside the aside). */}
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
      {aside ? (
        <aside
          // Named: the shell's sidebar is an <aside> too (landmark-unique).
          aria-label={t`Side panel`}
          className={cn(
            "grid min-w-0 grid-cols-1 content-start gap-6 lg:col-start-2",
            asideTop ? "lg:row-span-2 lg:row-start-2 lg:-mt-2" : "lg:row-span-3 lg:row-start-1",
          )}
        >
          {aside}
        </aside>
      ) : null}
      {activity ? (
        <div className={cn("min-w-0", twoColumns && "lg:col-start-1 lg:row-start-3")}>{activity}</div>
      ) : null}
    </div>
  );
}

/** A titled section of the main column or the aside (h2 + optional action in the title row). */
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
  /** Aside panels: a bordered card. */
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
