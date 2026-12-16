import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import { AlertTriangleIcon, ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Risk } from "@/api/generated/model/risk";
import type { RiskCounts } from "@/api/generated/model/riskCounts";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { SkeletonText } from "@/shared/async/skeletons";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const riskLinkClass =
  "relative z-10 inline-flex min-h-6 items-center gap-1 rounded-sm font-medium underline underline-offset-4 hover:decoration-2 pointer-coarse:min-h-11";

export function notMeasuredExcludingMonitoring(counts: RiskCounts): number {
  return counts.not_measured - counts.monitoring;
}

export function RiskLine({
  status,
  children,
  link,
}: {
  status: "late" | "at_risk";
  children: ReactNode;
  link?: LinkOptions | undefined;
}) {
  const Icon = status === "late" ? ClockIcon : AlertTriangleIcon;
  const tone = status === "late" ? "text-status-late" : "text-status-at-risk";
  const content = (
    <>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </>
  );
  return link ? (
    <Link {...link} className={cn(riskLinkClass, tone)}>
      {content}
    </Link>
  ) : (
    <span className={cn("inline-flex min-h-6 items-center gap-1 font-medium", tone)}>
      {content}
    </span>
  );
}

function RestLine({
  counts,
  monitoring,
  onTrackLink,
  notMeasuredLink,
}: {
  counts: RiskCounts;
  monitoring: boolean;
  onTrackLink?: LinkOptions | undefined;
  notMeasuredLink?: LinkOptions | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const notMeasuredCount = monitoring
    ? notMeasuredExcludingMonitoring(counts)
    : counts.not_measured;
  const onTrack = format.number(counts.on_track);
  const notMeasured = format.number(notMeasuredCount);
  const monitored = format.number(counts.monitoring);
  const linked = (text: string, link: LinkOptions | undefined) =>
    link ? (
      <Link
        {...link}
        className="relative z-10 rounded-sm underline underline-offset-4 hover:text-foreground"
      >
        {text}
      </Link>
    ) : (
      text
    );
  const parts = [
    counts.on_track > 0
      ? { key: "on_track", node: linked(t`${onTrack} on track`, onTrackLink) }
      : null,
    notMeasuredCount > 0
      ? { key: "not_measured", node: linked(t`${notMeasured} not measured yet`, notMeasuredLink) }
      : null,
    monitoring && counts.monitoring > 0
      ? { key: "monitoring", node: t`${monitored} monitoring` }
      : null,
  ].filter((p) => p !== null);
  if (parts.length === 0) return null;
  return (
    <span className="font-numeric flex flex-wrap gap-x-1 text-muted-foreground tabular-nums">
      {parts.map((p, i) => (
        <span key={p.key}>
          {p.node}
          {i < parts.length - 1 ? " ·" : null}
        </span>
      ))}
    </span>
  );
}

export function RiskTile({
  label,
  counts,
  busy = false,
  countLink,
  notMeasuredLink,
  monitoring = false,
}: {
  label: ReactNode;
  counts: RiskCounts | undefined;
  busy?: boolean;
  countLink?: ((risk: Risk) => LinkOptions) | undefined;
  notMeasuredLink?: LinkOptions | undefined;
  monitoring?: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const late = counts ? format.number(counts.late) : "";
  const atRisk = counts ? format.number(counts.at_risk) : "";
  return (
    <section
      className={cn(
        "grid min-h-[8.5rem] content-start gap-1 rounded-xl border bg-card p-4 transition-opacity",
        busy && "opacity-60",
      )}
    >
      <h2 className="truncate text-sm font-normal text-muted-foreground">{label}</h2>
      <div className="font-numeric text-3xl leading-10 font-semibold tabular-nums">
        {counts ? format.number(counts.total) : <SkeletonText width="4rem" className="my-1 h-8" />}
      </div>
      {counts ? (
        <div className="grid content-start gap-0.5 text-sm">
          {counts.late > 0 ? (
            <RiskLine status="late" link={countLink?.("late")}>
              {t`${late} late`}
            </RiskLine>
          ) : null}
          {counts.at_risk > 0 ? (
            <RiskLine status="at_risk" link={countLink?.("at_risk")}>
              {t`${atRisk} at risk`}
            </RiskLine>
          ) : null}
          <RestLine
            counts={counts}
            monitoring={monitoring}
            onTrackLink={countLink?.("on_track")}
            notMeasuredLink={notMeasuredLink}
          />
        </div>
      ) : (
        <div className="grid content-start gap-0.5 text-sm">
          <span
            className={cn(
              "hidden min-h-6 items-center sm:inline-flex",
              countLink && "pointer-coarse:min-h-11",
            )}
          >
            <SkeletonText width="5rem" />
          </span>
          <span
            className={cn(
              "inline-flex min-h-6 items-center",
              countLink && "pointer-coarse:min-h-11",
            )}
          >
            <SkeletonText width="6rem" />
          </span>
          <SkeletonText width="12rem" />
        </div>
      )}
    </section>
  );
}

export function RiskCountsInline({
  counts,
  link,
}: {
  counts: RiskCounts;
  link?: ((risk: RiskStatus) => LinkOptions) | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const total = format.number(counts.total);
  const late = format.number(counts.late);
  const atRisk = format.number(counts.at_risk);
  return (
    <span className="font-numeric grid justify-items-start gap-0.5 text-sm tabular-nums">
      <span className="text-muted-foreground">
        {counts.total === 0 ? total : t`${total} total`}
      </span>
      {counts.late > 0 ? (
        <RiskLine status="late" link={link?.("late")}>
          {t`${late} late`}
        </RiskLine>
      ) : null}
      {counts.at_risk > 0 ? (
        <RiskLine status="at_risk" link={link?.("at_risk")}>
          {t`${atRisk} at risk`}
        </RiskLine>
      ) : null}
    </span>
  );
}
