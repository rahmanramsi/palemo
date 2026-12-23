import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useSession } from "@/app/session";
import { areasFor, homeFor } from "@/app/shell/shell-model";
import { aliasAreasFor, useCurrentNavItem } from "@/app/shell/use-page-title";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { PageTitleRow } from "@/shared/components/page-header-lead";
import { detailHeadingClass } from "@/shared/detail/detail-page";
import { isUnavailableError, noteSkeletonHeadingFocus } from "@/shared/detail/detail-nav";
import { cn } from "@/shared/lib/utils";

export type SkeletonActions = false | "row" | "menu-on-phone";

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
  crumb?: boolean;
  meta?: boolean;
  facts?: number;
  objectName?: string | undefined;
  context?: ReactNode;
  intro?: ReactNode;
  actions?: SkeletonActions;
  metaLinesOnPhone?: 1 | 2;
}) {
  return (
    <div className="grid gap-3">
      {crumb ? (
        <div className="flex text-sm">
          <SkeletonText
            width="14rem"
            className="max-lg:h-7 max-lg:w-24! pointer-coarse:max-lg:h-11"
          />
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
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="grid min-w-0 flex-1 basis-48 grid-cols-1 gap-2 sm:basis-80">
          <PageTitleRow>
            <div aria-hidden="true" className={cn(detailHeadingClass, "w-full")}>
              <SkeletonBlock className="h-[1lh] w-3/4 max-w-xl rounded-lg" />
            </div>
          </PageTitleRow>
          {meta ? (
            <div className="grid gap-y-2">
              <SkeletonText width="10rem" className="h-6 pointer-coarse:h-8" />
              {metaLinesOnPhone === 2 ? (
                <SkeletonText width="12rem" className="h-6 sm:hidden pointer-coarse:h-8" />
              ) : null}
            </div>
          ) : null}
          {context ? <div className="pt-1">{context}</div> : null}
        </div>
        {actions ? (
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
            ? "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]"
            : "grid grid-cols-1 gap-6"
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

interface UnavailableCopy {
  title: string;
  list: { label: string; link: LinkOptions };
}

export function DetailUnavailable({ title, list }: UnavailableCopy) {
  const { t } = useLingui();
  const target = useReachableList(list);
  return (
    <div className="grid max-w-xl min-w-0 grid-cols-1 content-start gap-3 py-4">
      <PageTitleRow>
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className={detailHeadingClass}>
          {title}
        </h1>
      </PageTitleRow>
      <p className="text-sm text-muted-foreground">
        {t`It doesn’t exist, was deleted, or you don’t have access to it.`}
      </p>
      <Link {...target.link} className={buttonVariants({ className: "mt-2 w-fit" })}>
        {target.label}
      </Link>
    </div>
  );
}

function useReachableList(list: UnavailableCopy["list"]): UnavailableCopy["list"] {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { role, me } = useSession();
  if (!role) return list;
  const items = areasFor(role, me);
  const to = String(list.link.to ?? "");
  if (items.some((item) => to === item.to || to.startsWith(`${item.to}/`))) return list;
  const areaAliasesOfList = aliasAreasFor(to);
  if (items.some((item) => areaAliasesOfList.includes(item.to as string))) return list;
  const home = homeFor(role);
  const homeItem = items.find((item) => item.to === home.to);
  if (!homeItem) return list;
  const areaName = i18n._(homeItem.label);
  return { label: t`Go to ${areaName}`, link: home };
}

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
  objectName: string;
  errorTitle: string;
  aside?: boolean;
  facts?: number;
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
