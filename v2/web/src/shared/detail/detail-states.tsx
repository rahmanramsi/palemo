import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowLeftIcon, CompassIcon } from "lucide-react";

import { Centered } from "@/app/error-pages";
import { useSession } from "@/app/session";
import { areasFor, homeFor } from "@/app/shell/shell-model";
import { aliasAreasFor, useCurrentNavItem } from "@/app/shell/use-page-title";
import { buttonVariants } from "@/components/ui/button";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { PageFrame } from "@/shared/components/page-frame";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import {
  DETAIL_PANEL_ID,
  DETAIL_PANEL_STORAGE_KEY,
  detailBodyClass,
  detailHeadingClass,
} from "@/shared/detail/detail-page";
import { isUnavailableError, noteSkeletonHeadingFocus } from "@/shared/detail/detail-nav";
import { useSidePanel } from "@/shared/detail/side-panel-state";
import { cn } from "@/shared/lib/utils";

export type SkeletonActions = false | "row" | "menu";

const skeletonActionWidths = {
  row: "w-24 sm:w-52",
  menu: "w-9 pointer-coarse:w-11",
} as const;

export function DetailSkeleton({
  facts = 4,
  objectName,
  actions = false,
}: {
  facts?: number;
  objectName: string;
  actions?: SkeletonActions;
}) {
  const { t } = useLingui();
  const [frameRef, panel] = useSidePanel(DETAIL_PANEL_STORAGE_KEY);
  return (
    <PageFrame
      title={objectName}
      heading="content"
      barTitle={
        <>
          <span aria-hidden="true" data-slot="detail-breadcrumb" className="size-px" />
          <SkeletonText width="9rem" className="h-5" />
        </>
      }
      frameRef={frameRef}
      width="column"
      bodyClassName={detailBodyClass}
      actions={
        actions ? (
          <SkeletonBlock
            className={cn("h-9 rounded-lg pointer-coarse:h-11", skeletonActionWidths[actions])}
          />
        ) : null
      }
      panel={{
        id: DETAIL_PANEL_ID,
        label: t`Properties`,
        state: panel,
        content: (
          <div aria-hidden="true" className="grid gap-4">
            <SkeletonText width="5rem" className="h-7" />
            {Array.from({ length: facts }, (_, i) => (
              <SkeletonText key={i} width="10rem" className="h-5" />
            ))}
          </div>
        ),
      }}
    >
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="sr-only" onFocus={noteSkeletonHeadingFocus}>
        {objectName}
      </h1>
      <div aria-hidden="true" className="grid gap-2">
        <div className={detailHeadingClass}>
          <SkeletonBlock className="h-[1lh] w-3/4 max-w-xl rounded-lg" />
        </div>
        <SkeletonText width="10rem" className="h-6 pointer-coarse:h-8" />
        {panel.fits || facts === 0 ? null : (
          <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 border-y py-4 sm:grid-cols-3">
            {Array.from({ length: facts }, (_, i) => (
              <div key={i} className={cn("grid gap-0.5", i >= 3 && "max-md:hidden")}>
                <SkeletonText width="5rem" className="h-4" />
                <SkeletonText width="7rem" className="h-5" />
              </div>
            ))}
          </div>
        )}
      </div>
      <div aria-hidden="true" className="grid content-start gap-6">
        <SkeletonBlock className="h-40 rounded-xl" />
        <SkeletonBlock className="h-64 rounded-xl" />
      </div>
      <LoadingStatus />
    </PageFrame>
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
    <Centered embedded icon={<CompassIcon aria-hidden="true" className="size-6" />}>
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-2xl font-bold">
        {title}
      </h1>
      <p className="text-sm text-muted-foreground">
        {t`It doesn’t exist, was deleted, or you don’t have access to it.`}
      </p>
      <Link {...target.link} className={buttonVariants({ className: "mt-2 w-fit" })}>
        {target.label}
      </Link>
    </Centered>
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
        className: "min-w-0 text-muted-foreground pointer-coarse:h-11 pointer-coarse:px-3",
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
  facts,
  actions,
}: {
  query: { error: unknown; refetch: () => unknown };
  validId?: boolean;
  unavailable: UnavailableCopy;
  objectName: string;
  errorTitle: string;
  facts?: number;
  actions?: SkeletonActions;
}) {
  if (!validId || isUnavailableError(query.error)) return <DetailUnavailable {...unavailable} />;
  if (query.error) {
    return (
      <PageFrame title={objectName} back={<AreaParentLink />}>
        <ErrorState title={errorTitle} error={query.error} onRetry={() => void query.refetch()} />
      </PageFrame>
    );
  }
  return (
    <DetailSkeleton
      objectName={objectName}
      {...(facts === undefined ? {} : { facts })}
      {...(actions === undefined ? {} : { actions })}
    />
  );
}
