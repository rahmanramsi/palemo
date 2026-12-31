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
