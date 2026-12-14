// Loading, unavailable and error states of a detail route (D-25, D-26), inside the app shell.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";

import { homeFor, navigationFor } from "@/app/navigation";
import { useSession } from "@/app/session";
import { aliasAreasFor, useCurrentNavItem } from "@/app/shell/use-page-title";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { detailHeadingClass } from "@/shared/detail/detail-page";
import { isUnavailableError, noteSkeletonHeadingFocus } from "@/shared/detail/detail-nav";
import { cn } from "@/shared/lib/utils";

/**
 * Header actions to reserve while the record (and its `permissions`) loads (D-25): `false` when the
 * viewer will have none (pass a /me permission hint), `"row"` for a primary button + "More",
 * `"menu-on-phone"` when the primary docks in the phone bar (`stickyPrimaryOnPhone`) and only
 * "More" stays in the header below md.
 */
export type SkeletonActions = false | "row" | "menu-on-phone";

/**
 * DetailPage's header while the record loads: crumb (or phone parent link), title, status line,
 * facts strip. A visually hidden <h1> names the object, so focus after navigation lands on a page
 * heading (UX §5.2); DetailPage moves it to the record's <h1> when the record arrives.
 */
export function DetailHeaderSkeleton({
  crumb = true,
  meta = true,
  facts = 4,
  objectName,
  context,
  intro,
  actions = false,
  metaLinesOnPhone = 1,
}: {
  /** False for a record without a level above it (e.g. "My division"). */
  crumb?: boolean;
  /** False when the header has no status/meta line. */
  meta?: boolean;
  facts?: number;
  objectName?: string | undefined;
  /** DetailPage's `context` while the record loads (same place: under the title's meta line). */
  context?: ReactNode;
  /** DetailPage's `intro` while the record loads (same place, its own skeleton). */
  intro?: ReactNode;
  /** Space reserved for the header actions (see `SkeletonActions`). */
  actions?: SkeletonActions;
  /** Lines the meta line wraps to below sm (status, owner, ID…), so the facts don't move. */
  metaLinesOnPhone?: 1 | 2;
}) {
  return (
    <div className="grid gap-3">
      {/* lg: one breadcrumb line (text-sm). Below lg: the parent link button (h-7, 44px touch). */}
      {crumb ? (
        <div className="flex text-sm">
          <SkeletonText
            width="14rem"
            className="max-lg:h-7 max-lg:w-24! pointer-coarse:max-lg:h-11"
          />
          {/* Counts as the breadcrumb from the first frame (lg only, like the real one), so the top
              bar's area name stays hidden through loading instead of showing and then hiding when
              the breadcrumb arrives (F-r8-019). */}
          <span
            aria-hidden="true"
            data-slot="detail-breadcrumb"
            className="hidden size-px lg:block"
          />
        </div>
      ) : null}
      {objectName ? (
        <h1
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          className="sr-only"
          onFocus={noteSkeletonHeadingFocus}
        >
          {objectName}
        </h1>
      ) : null}
      {/* DetailPage's title row: title + meta (gap-2), the actions beside it, wrapping below it
          on narrow screens exactly like the loaded header (D-25, F-r6-007). */}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="grid min-w-0 flex-1 basis-48 grid-cols-1 gap-2 sm:basis-80">
          {/* One line of the real heading's font and line height. */}
          <div aria-hidden="true" className={cn(detailHeadingClass, "w-full")}>
            <SkeletonBlock className="h-[1lh] w-3/4 max-w-xl rounded-lg" />
          </div>
          {/* The meta line: the copyable ID's icon button sets its height (size-8 on touch). */}
          {meta ? (
            <div className="grid gap-y-2">
              <SkeletonText width="10rem" className="h-6 pointer-coarse:h-8" />
              {metaLinesOnPhone === 2 ? (
                <SkeletonText width="12rem" className="h-6 sm:hidden pointer-coarse:h-8" />
              ) : null}
            </div>
          ) : null}
          {/* DetailPage's context selector, in the title block (F-r7-046). */}
          {context ? <div className="pt-1">{context}</div> : null}
        </div>
        {actions ? (
          // Empty reserved space, never a button skeleton (D-25): a typical primary + "More".
          <div
            aria-hidden="true"
            data-slot="detail-actions-reserve"
            className={cn(
              "h-9 shrink-0 pointer-coarse:h-11",
              actions === "menu-on-phone"
                ? "w-9 pointer-coarse:w-11 md:w-52 md:pointer-coarse:w-56"
                : "w-52 pointer-coarse:w-56",
            )}
          />
        ) : null}
      </div>
      {facts > 0 ? (
        <div
          aria-hidden="true"
          className="grid grid-cols-2 gap-x-6 gap-y-3 border-y py-4 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]"
        >
          {Array.from({ length: facts }, (_, i) => (
            // Same heights as a fact: text-xs label (16 px), gap-0.5, text-sm value (20 px).
            <div key={i} className={cn("grid gap-0.5", i >= 3 && "max-md:hidden")}>
              <SkeletonText width="5rem" className="h-4" />
              <SkeletonText width="7rem" className="h-5" />
            </div>
          ))}
        </div>
      ) : null}
      {intro}
    </div>
  );
}

/** Same slots and sizes as DetailPage: header skeleton, then main + aside. */
export function DetailSkeleton({
  aside = true,
  facts = 4,
  objectName,
  actions = false,
  metaLinesOnPhone = 1,
}: {
  aside?: boolean;
  facts?: number;
  objectName?: string;
  actions?: SkeletonActions;
  metaLinesOnPhone?: 1 | 2;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 md:gap-8">
      <DetailHeaderSkeleton
        facts={facts}
        objectName={objectName}
        actions={actions}
        metaLinesOnPhone={metaLinesOnPhone}
      />
      <div
        aria-hidden="true"
        className={
          aside
            ? "grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]"
            : "grid grid-cols-1 gap-8"
        }
      >
        <div className="grid content-start gap-6">
          <SkeletonBlock className="h-40 rounded-xl" />
          <SkeletonBlock className="h-64 rounded-xl" />
        </div>
        {aside ? <SkeletonBlock className="h-56 rounded-xl" /> : null}
      </div>
      <LoadingStatus />
    </div>
  );
}

export interface UnavailableCopy {
  /** "<Object> not available", e.g. t`Task not available`. */
  title: string;
  /** Link to the list the record belongs to. */
  list: { label: string; link: LinkOptions };
}

/**
 * One page for 404, 403 and malformed ids (D-26): no status code, request ID, error colour or
 * breadcrumb, so a record the user may not open looks the same as one that doesn't exist.
 */
export function DetailUnavailable({ title, list }: UnavailableCopy) {
  const { t } = useLingui();
  const target = useReachableList(list);
  return (
    <div className="grid max-w-xl min-w-0 grid-cols-1 content-start gap-3 py-4">
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className={detailHeadingClass}>
        {title}
      </h1>
      <p className="text-sm text-muted-foreground">
        {t`It doesn’t exist, was deleted, or you don’t have access to it.`}
      </p>
      <Link {...target.link} className={buttonVariants({ className: "mt-2 w-fit" })}>
        {target.label}
      </Link>
    </div>
  );
}

/**
 * The record's list when the role has it (or the area it sits in, also through an area alias) in
 * its navigation, otherwise the role's home (F-r3-021:
 * admins have no My work or Projects area, so a missing task or project sends them to
 * Organization, an area they do have).
 */
function useReachableList(list: UnavailableCopy["list"]): UnavailableCopy["list"] {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { role, me } = useSession();
  if (!role) return list;
  const nav = navigationFor(role, me?.permissions);
  const items = [...nav.primary, ...nav.secondary, ...nav.installation];
  // A list inside an area ("/projects/templates" under Projects) is reachable too (F-r6-027).
  const to = String(list.link.to ?? "");
  if (items.some((item) => to === item.to || to.startsWith(`${item.to}/`))) return list;
  // A list that sits in another area for this role (admins reach /projects under Overview, PLAN
  // §4) is reachable too: link the list, not the home (D-26, F-r7-018).
  const aliases = aliasAreasFor(to);
  if (items.some((item) => aliases.includes(item.to as string))) return list;
  const home = homeFor(role);
  const homeItem = items.find((item) => item.to === home.to);
  if (!homeItem) return list;
  const areaName = i18n._(homeItem.label);
  return { label: t`Go to ${areaName}`, link: home as LinkOptions };
}

/**
 * A failed load keeps its place (IA-12, D-19, F-r6-038): a link back to the current nav area (the
 * one the shell marks active, e.g. the previous area while a task's own area is unknown), in the
 * place of the parent link. Not on the unavailable page (D-26: no breadcrumb there).
 */
function AreaParentLink() {
  const { i18n } = useLinguiRuntime();
  const area = useCurrentNavItem();
  if (!area) return null;
  return (
    <Link
      to={area.to}
      className={buttonVariants({
        variant: "ghost",
        size: "sm",
        className: "-ms-2 w-fit max-w-full pointer-coarse:h-11 pointer-coarse:px-3",
      })}
    >
      <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" className="rtl:-scale-x-100" />
      <span className="truncate">{i18n._(area.label)}</span>
    </Link>
  );
}

/**
 * Everything but the loaded record: unavailable (invalid id, 400/403/404/422), a retryable error
 * (with a visually hidden <h1> naming the object), or the skeleton.
 */
export function DetailFallback({
  query,
  validId = true,
  unavailable,
  objectName,
  errorTitle,
  aside,
  facts,
  actions,
  metaLinesOnPhone,
}: {
  query: { error: unknown; refetch: () => unknown };
  validId?: boolean;
  unavailable: UnavailableCopy;
  /** The object's kind ("Task"): the hidden page heading while loading or failed. */
  objectName: string;
  /** Visible title of a failed load, one whole string per object: t`Task couldn’t be loaded` (W-26, D-14). */
  errorTitle: string;
  aside?: boolean;
  facts?: number;
  /** Header actions to reserve while loading (D-25). */
  actions?: SkeletonActions;
  metaLinesOnPhone?: 1 | 2;
}) {
  if (!validId || isUnavailableError(query.error)) return <DetailUnavailable {...unavailable} />;
  if (query.error) {
    return (
      <div className="grid gap-4">
        <AreaParentLink />
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="sr-only">
          {objectName}
        </h1>
        <ErrorState title={errorTitle} error={query.error} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  return (
    <DetailSkeleton
      objectName={objectName}
      {...(aside === undefined ? {} : { aside })}
      {...(facts === undefined ? {} : { facts })}
      {...(actions === undefined ? {} : { actions })}
      {...(metaLinesOnPhone === undefined ? {} : { metaLinesOnPhone })}
    />
  );
}
