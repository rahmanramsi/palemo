import { useLingui } from "@lingui/react/macro";
import { useState, type ReactNode } from "react";

import type { UserSummary } from "@/api/generated/model/userSummary";
import { useSetOwnedNavArea } from "@/app/shell/use-page-title";
import { Button } from "@/components/ui/button";
import { PageFrame } from "@/shared/components/page-frame";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import type { DetailCrumb } from "@/shared/detail/crumb";
import { DetailOverflowMenu, type DetailAction } from "@/shared/detail/detail-actions";
import { DetailInfo, DetailInfoLines, type DetailInfoProps } from "@/shared/detail/detail-info";
import { useOriginCrumbs, type OriginDivision } from "@/shared/detail/origin-crumbs";
import { PeopleSection } from "@/shared/detail/people-section";
import { useSidePanel } from "@/shared/detail/side-panel-state";
import { LateBadge } from "@/shared/display/status-badge";
import { cn } from "@/shared/lib/utils";

export type { DetailCrumb };

export interface DetailFact {
  label: string;
  value: ReactNode;
}

export type DetailFactEntry = DetailFact | false | null | undefined;

export const detailHeadingClass =
  "w-full max-w-full text-2xl leading-tight font-semibold tracking-[-0.01em] [overflow-wrap:anywhere]";
export const detailBodyClass = "gap-6 pt-5 sm:pt-8";
export const DETAIL_PANEL_ID = "detail-properties-panel";
export const DETAIL_PANEL_STORAGE_KEY = "palemo-detail-properties";

const factLimits = { shown: 5, onPhone: 3 };

export function DetailFacts({
  facts,
  className,
}: {
  facts: readonly DetailFactEntry[];
  className?: string;
}) {
  const { t } = useLingui();
  const [expanded, setExpanded] = useState(false);
  const shown = facts.filter((f): f is DetailFact => Boolean(f)).slice(0, factLimits.shown);
  if (shown.length === 0) return null;
  const folded = shown.length > factLimits.onPhone;
  return (
    <div className={cn("grid min-w-0 grid-cols-1 gap-2", className)}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        {shown.map((fact, i) => (
          <div
            key={fact.label}
            className={cn(
              "grid min-w-0 content-start gap-0.5",
              i >= factLimits.onPhone && !expanded && "max-md:hidden",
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

export interface DetailPeople {
  id: string;
  members: readonly Pick<UserSummary, "id" | "name">[];
  reviewers: readonly Pick<UserSummary, "id" | "name">[];
  onManage?: (() => void) | undefined;
}

export interface DetailPageProps {
  title: string;
  module: string;
  crumbs: DetailCrumb[];
  navArea?: string | undefined;
  originDivision?: OriginDivision | undefined;
  late?: boolean;
  help?: ReactNode;
  status?: ReactNode;
  meta?: ReactNode;
  primaryAction?: ReactNode;
  overflowActions?: readonly DetailAction[];
  banner?: ReactNode;
  facts?: readonly DetailFactEntry[];
  description?: string | null;
  board?: ReactNode;
  main?: ReactNode;
  childList?: ReactNode;
  people?: DetailPeople | undefined;
  info?: DetailInfoProps | undefined;
  activity?: ReactNode;
  children?: ReactNode;
}

export function DetailPage({
  title,
  module,
  crumbs,
  navArea,
  originDivision,
  late = false,
  help,
  status,
  meta,
  primaryAction,
  overflowActions = [],
  banner,
  facts = [],
  description,
  board,
  main,
  childList,
  people,
  info,
  activity,
  children,
}: DetailPageProps) {
  const { t } = useLingui();
  useSetOwnedNavArea(navArea);
  const shownCrumbs = useOriginCrumbs(crumbs, originDivision);
  const [frameRef, panel] = useSidePanel(DETAIL_PANEL_STORAGE_KEY);
  return (
    <PageFrame
      title={title}
      heading="content"
      documentTitle={`${title} – ${module}`}
      crumbs={shownCrumbs}
      frameRef={frameRef}
      width={board ? "full" : "column"}
      bodyClassName={detailBodyClass}
      actions={
        <>
          {activity}
          {primaryAction ? (
            <div className="contents" data-slot="detail-primary-action">
              {primaryAction}
            </div>
          ) : null}
          <DetailOverflowMenu actions={overflowActions} variant="ghost" />
        </>
      }
      panel={{
        id: DETAIL_PANEL_ID,
        label: t`Properties`,
        state: panel,
        content: <DetailProperties facts={facts} people={people} info={info} />,
      }}
      after={children}
    >
      <header className="grid min-w-0 grid-cols-1 gap-2">
        <div className={cn("flex min-w-0 items-center gap-x-2 gap-y-1", late && "flex-wrap")}>
          <h1
            id={PAGE_HEADING_ID}
            tabIndex={-1}
            title={title}
            className={cn(detailHeadingClass, "w-auto")}
          >
            {title}
          </h1>
          {late ? <LateBadge /> : null}
          {help}
        </div>
        {status || meta ? (
          <div className="flex min-w-0 flex-wrap content-start items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
            {status}
            {meta}
          </div>
        ) : null}
        {description ? (
          <p className="max-w-[65ch] text-sm [overflow-wrap:anywhere] whitespace-pre-line">
            {description}
          </p>
        ) : null}
        {banner}
        {panel.fits ? null : <DetailFacts facts={facts} className="mt-2 border-y py-4" />}
      </header>
      {board}
      {childList}
      {main}
      {panel.fits ? null : (
        <>
          {people ? <PeopleSection {...people} card /> : null}
          {info ? <DetailInfo {...info} /> : null}
        </>
      )}
    </PageFrame>
  );
}

function DetailProperties({
  facts,
  people,
  info,
}: {
  facts: readonly DetailFactEntry[];
  people: DetailPeople | undefined;
  info: DetailInfoProps | undefined;
}) {
  const { t } = useLingui();
  const rows = facts.filter((fact): fact is DetailFact => Boolean(fact));
  return (
    <div className="grid grid-cols-1 gap-5" data-slot="detail-properties">
      <div className="grid grid-cols-1 gap-2">
        <h2 className="py-1 text-sm font-semibold">{t`Properties`}</h2>
        <dl className="grid grid-cols-1 gap-3">
          {rows.map((fact) => (
            <div
              key={fact.label}
              className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] gap-x-2 text-[0.8125rem]/5"
            >
              <dt className="text-muted-foreground [overflow-wrap:anywhere]">{fact.label}</dt>
              <dd className="min-w-0 [overflow-wrap:anywhere]">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {people ? <PeopleSection {...people} /> : null}
      {info ? <DetailInfoLines {...info} /> : null}
    </div>
  );
}
