// Risk counts (RiskCounts: on_track / at_risk / late / not_measured / total) as shown by the API.
// Objectives and KPIs also count "Not measured yet" (`not_measured`, always 0 for projects). KPIs
// split off "Monitoring" (`monitoring`, a subset of `not_measured`): the contract's "Not measured
// yet" figure is then `not_measured − monitoring` (RiskCounts docs), "Monitoring" = `monitoring`. Risk is never
// color alone: every count carries an icon and a text label (UX §7.6, WCAG 1.4.1). The thin
// segmented bar is decorative (aria-hidden); the figures beside it carry the information.
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { AlertTriangleIcon, CheckIcon, ClockIcon, EyeIcon, MinusIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Risk } from "@/api/generated/model/risk";
import type { RiskCounts } from "@/api/generated/model/riskCounts";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { SkeletonText } from "@/shared/async/skeletons";
import { monitoringLabel } from "@/features/objectives/labels";
import { RiskBadge, RiskStatusBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const risks = ["late", "at_risk", "on_track"] as const;
const segmentClass = {
  on_track: "bg-status-on-track",
  at_risk: "bg-status-at-risk",
  late: "bg-status-late",
  not_measured: "bg-muted-foreground/40",
} as const;

/** Thin part-to-whole bar of the risk counts (widths only; no numbers are derived for display). */
function RiskBar({ counts }: { counts: RiskCounts }) {
  return (
    <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted">
      {counts.total > 0
        ? (["on_track", "at_risk", "late", "not_measured"] as const).map((r) =>
            counts[r] > 0 ? (
              <div
                key={r}
                className={cn("h-full", segmentClass[r])}
                style={{ width: `${(counts[r] / counts.total) * 100}%` }}
              />
            ) : null,
          )
        : null}
    </div>
  );
}

/** "Not measured yet" without the monitoring KPIs (RiskCounts: `monitoring` ⊂ `not_measured`). */
export function notMeasuredOnly(counts: RiskCounts): number {
  return counts.not_measured - counts.monitoring;
}

/**
 * Tile: total, bar and one line per risk (icon + label + count). Fixed height for CLS 0: every
 * tile reserves the "Not measured yet" and "Monitoring" lines, so tiles in one row line up.
 */
export function RiskTile({
  label,
  counts,
  busy = false,
  footer,
  countLink,
  measured = false,
  notMeasuredLink,
  monitoring = false,
  help,
}: {
  label: ReactNode;
  /** "?" with the risk rule next to the label (W-36), e.g. `<RiskHelp kind="project" />`. */
  help?: ReactNode;
  counts: RiskCounts | undefined;
  busy?: boolean;
  footer?: ReactNode;
  /** Where a count opens: the list filtered by that risk (IA-15, F-r3-031). None: plain text. */
  countLink?: ((risk: Risk) => LinkOptions) | undefined;
  /** Objectives and KPIs (`RiskStatus`): adds the "Not measured yet" line. */
  measured?: boolean;
  /** Where the "Not measured yet" count opens (the list filtered by `not_measured`). */
  notMeasuredLink?: LinkOptions | undefined;
  /** KPIs: adds the "Monitoring" line (`monitoring`), taken out of "Not measured yet". */
  monitoring?: boolean;
}) {
  const format = useFormat();
  const { i18n } = useLinguiRuntime();
  const notMeasured = counts ? (monitoring ? notMeasuredOnly(counts) : counts.not_measured) : 0;
  const countLinkClass =
    "inline-flex min-h-6 min-w-6 items-center justify-end font-medium underline underline-offset-4";
  return (
    <section
      className={cn(
        "grid h-[16.5rem] grid-rows-[1.25rem_2.5rem_0.5rem_1fr] gap-2 rounded-xl border bg-card p-4 transition-opacity",
        busy && "opacity-60",
      )}
    >
      <div className="flex min-w-0 items-center gap-1">
        <h2 className="truncate text-sm font-normal text-muted-foreground">{label}</h2>
        {help}
      </div>
      <div className="font-numeric text-3xl leading-10 font-semibold tabular-nums">
        {counts ? (
          format.number(counts.total)
        ) : (
          <SkeletonText width="4rem" className="h-8 align-middle" />
        )}
      </div>
      {counts ? <RiskBar counts={counts} /> : <SkeletonText className="h-2" />}
      <dl className="grid content-start gap-1 text-sm">
        {risks.map((r) => (
          <div key={r} className="flex h-6 items-center justify-between gap-2">
            <dt>
              <RiskBadge risk={r} />
            </dt>
            <dd className="font-numeric tabular-nums">
              {!counts ? (
                <SkeletonText width="2rem" />
              ) : countLink && counts[r] > 0 ? (
                <Link {...countLink(r)} className={countLinkClass}>
                  {format.number(counts[r])}
                </Link>
              ) : (
                format.number(counts[r])
              )}
            </dd>
          </div>
        ))}
        {measured ? (
          <div className="flex h-6 items-center justify-between gap-2">
            <dt>
              <RiskStatusBadge status="not_measured" />
            </dt>
            <dd className="font-numeric tabular-nums">
              {!counts ? (
                <SkeletonText width="2rem" />
              ) : notMeasuredLink && notMeasured > 0 ? (
                <Link {...notMeasuredLink} className={countLinkClass}>
                  {format.number(notMeasured)}
                </Link>
              ) : (
                format.number(notMeasured)
              )}
            </dd>
          </div>
        ) : null}
        {monitoring ? (
          <div className="flex h-6 items-center justify-between gap-2">
            <dt>
              <StatusBadge tone="neutral" icon={EyeIcon}>
                {i18n._(monitoringLabel)}
              </StatusBadge>
            </dt>
            <dd className="font-numeric tabular-nums">
              {counts ? format.number(counts.monitoring) : <SkeletonText width="2rem" />}
            </dd>
          </div>
        ) : null}
        {footer ? <div className="truncate text-xs text-muted-foreground">{footer}</div> : null}
      </dl>
    </section>
  );
}

/**
 * Compact cell for tables and cards: late and at-risk counts as badges ("2 late"), or "n on track",
 * "n not measured yet" and "n monitoring" when nothing is at risk, plus "n total" (whole
 * messages, W-18). `monitoring` is 0 for objectives and projects.
 */
export function RiskCountsInline({
  counts,
  link,
}: {
  counts: RiskCounts;
  /**
   * Where a badge opens: the list filtered by that risk (IA-15, same rule as the tiles). None:
   * plain badges. The links sit above a card-wide stretched link (phone cards).
   */
  link?: ((risk: RiskStatus) => LinkOptions) | undefined;
}) {
  const { t } = useLingui();
  const linked = (risk: RiskStatus, badge: ReactNode) =>
    link ? (
      <Link
        {...link(risk)}
        className="relative z-10 rounded-md [&>*]:underline [&>*]:underline-offset-4 hover:[&>*]:decoration-2"
      >
        {badge}
      </Link>
    ) : (
      badge
    );
  const format = useFormat();
  // Nothing to count: a plain muted 0 (a count), not "None", which reads like "no risk" (W-11).
  if (counts.total === 0) {
    return (
      <span className="font-numeric text-muted-foreground tabular-nums">{format.number(0)}</span>
    );
  }
  const late = format.number(counts.late);
  const atRisk = format.number(counts.at_risk);
  const onTrack = format.number(counts.on_track);
  const notMeasuredCount = notMeasuredOnly(counts);
  const notMeasured = format.number(notMeasuredCount);
  const monitoringCount = counts.monitoring;
  const monitored = format.number(monitoringCount);
  const total = format.number(counts.total);
  return (
    <span className="font-numeric inline-flex flex-wrap items-center gap-1.5 tabular-nums">
      {counts.late > 0
        ? linked(
            "late",
            <StatusBadge tone="late" icon={ClockIcon}>
              {t`${late} late`}
            </StatusBadge>,
          )
        : null}
      {counts.at_risk > 0
        ? linked(
            "at_risk",
            <StatusBadge tone="at_risk" icon={AlertTriangleIcon}>
              {t`${atRisk} at risk`}
            </StatusBadge>,
          )
        : null}
      {counts.late === 0 && counts.at_risk === 0 && counts.on_track > 0
        ? linked(
            "on_track",
            <StatusBadge tone="on_track" icon={CheckIcon}>
              {t`${onTrack} on track`}
            </StatusBadge>,
          )
        : null}
      {counts.late === 0 && counts.at_risk === 0 && notMeasuredCount > 0
        ? linked(
            "not_measured",
            <StatusBadge tone="neutral" icon={MinusIcon}>
              {t`${notMeasured} not measured yet`}
            </StatusBadge>,
          )
        : null}
      {counts.late === 0 && counts.at_risk === 0 && monitoringCount > 0 ? (
        <StatusBadge tone="neutral" icon={EyeIcon}>
          {t`${monitored} monitoring`}
        </StatusBadge>
      ) : null}
      <span className="text-xs text-muted-foreground">{t`${total} total`}</span>
    </span>
  );
}
