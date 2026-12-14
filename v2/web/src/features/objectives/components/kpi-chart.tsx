// Lazy chunk (contract-web.md §F): KPI detail chart, hand-written SVG (no chart dependency).
// Two series over the periods of the year (`Kpi.periods`, R1/R6): "Actual to date"
// (`actual_to_date` of the periods with a check-in, solid line with points, broken at periods
// without one) against "Expected" (`expected`, dashed: rising per
// period for Total, the target for Average/Latest). Values are the API's. The caller reserves the
// height; the period table below is the text equivalent (UX §7.6), so the SVG is one labelled image.
import { useLingui } from "@lingui/react/macro";
import { useLayoutEffect, useRef, useState } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";

/** Must match the box the caller reserves (`KPI_CHART_HEIGHT` in kpi-detail-page). */
const HEIGHT = 240;
const LEGEND = 28;
const PAD = { top: 12, right: 12, bottom: 28, left: 56 };

function niceStep(range: number, ticks: number): number {
  const raw = range / ticks;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10;
  return nice * power;
}

export default function KpiChart({ kpi, describedBy }: { kpi: Kpi; describedBy?: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w !== undefined) setWidth(Math.round(w));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const periods = kpi.periods ?? [];
  // JR-3: an actual point only for a started period WITH a check-in. A period without one breaks
  // the line (`actual_to_date` repeats the earlier value there, which would draw a fake flat
  // segment); future periods are not drawn. A point between two gaps stays visible as a dot.
  const today = todayInZone(format.timeZone);
  const actualAt = (i: number) => {
    const p = periods[i];
    return p && p.checkin !== null && p.period.start <= today ? p.actual_to_date : null;
  };
  const values = periods.flatMap((p, i) =>
    [p.expected, actualAt(i)].filter((v): v is number => v !== null),
  );
  const min = Math.min(0, ...values);
  const maxRaw = Math.max(0, ...values);
  const max = maxRaw === min ? min + 1 : maxRaw;
  const step = niceStep(max - min, 4);
  const yMin = Math.floor(min / step) * step;
  const yMax = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));

  const plotH = HEIGHT - LEGEND - PAD.top - PAD.bottom;
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const n = periods.length;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (plotW * (i + 0.5)) / n);
  const y = (v: number) => LEGEND + PAD.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const path = (pick: (i: number) => number | null) => {
    let d = "";
    let pen = false;
    periods.forEach((_, i) => {
      const v = pick(i);
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const expected = path((i) => periods[i]?.expected ?? null);
  const actual = path(actualAt);
  // Show every label when there is room (≥ 32 px per period), else every second/third one.
  const every = n === 0 ? 1 : Math.max(1, Math.ceil(32 / Math.max(1, plotW / n)));
  const tickText = (v: number) => format.number(v, { notation: "compact" });

  return (
    <div ref={ref} className="h-full w-full">
      {width > 0 ? (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={t`Actual to date and expected value per period`}
          {...(describedBy ? { "aria-describedby": describedBy } : {})}
          className="block font-numeric text-xs tabular-nums"
        >
          {/* Legend (direct, top left): no color-only meaning, the dash pattern differs too. */}
          <g transform={`translate(${PAD.left},14)`} className="fill-muted-foreground">
            <line x1={0} x2={18} y1={0} y2={0} className="stroke-primary" strokeWidth={2} />
            <circle cx={9} cy={0} r={3} className="fill-primary" />
            <text x={24} y={4}>
              {t`Actual to date`}
            </text>
            <line
              x1={130}
              x2={148}
              y1={0}
              y2={0}
              className="stroke-muted-foreground"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
            <text x={154} y={4}>
              {t`Expected`}
            </text>
          </g>
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(v)}
                y2={y(v)}
                className={v === 0 ? "stroke-border" : "stroke-border/60"}
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y(v) + 4}
                textAnchor="end"
                className="fill-muted-foreground"
              >
                {tickText(v)}
              </text>
            </g>
          ))}
          {periods.map((p, i) =>
            i % every === 0 ? (
              <text
                key={p.period.start}
                x={x(i)}
                y={HEIGHT - 8}
                textAnchor="middle"
                className="fill-muted-foreground"
              >
                {periodText(p.period.label)}
              </text>
            ) : null,
          )}
          <path
            d={expected}
            fill="none"
            className="stroke-muted-foreground"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
          <path d={actual} fill="none" className="stroke-primary" strokeWidth={2} />
          {periods.map((p, i) => {
            const v = actualAt(i);
            return v === null ? null : (
              <circle
                key={p.period.start}
                cx={x(i)}
                cy={y(v)}
                r={3.5}
                className="fill-primary stroke-background"
                strokeWidth={1.5}
              />
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}
