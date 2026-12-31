import { useLayoutEffect, useRef, useState } from "react";

import { useFormat } from "@/shared/lib/format";

export type SchedulePoint = {
  key: string;
  label: string;
  actual: number | null;
  expected: number | null;
};

const PAD = { top: 12, right: 12, bottom: 28 };
const AXIS_MIN_WIDTH = 56;
const AXIS_CHAR_WIDTH = 7.5;
const AXIS_GAP = 16;

function niceStep(range: number, ticks: number): number {
  const raw = range / ticks;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const nice = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10;
  return nice * power;
}

export function ScheduleChart({
  points,
  label,
  actualLabel,
  expectedLabel,
  tickText,
  describedBy,
}: {
  points: readonly SchedulePoint[];
  label: string;
  actualLabel: string;
  expectedLabel: string;
  tickText?: (value: number) => string;
  describedBy?: string | undefined;
}) {
  const format = useFormat();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setSize({ width: el.clientWidth, height: el.clientHeight });
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) setSize({ width: Math.round(box.width), height: Math.round(box.height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;

  const values = points
    .flatMap((p) => [p.expected, p.actual])
    .filter((v): v is number => v !== null);
  const min = Math.min(0, ...values);
  const maxRaw = Math.max(0, ...values);
  const max = maxRaw === min ? min + 1 : maxRaw;
  const step = niceStep(max - min, 4);
  const yMin = Math.floor(min / step) * step;
  const yMax = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));

  const textOf = tickText ?? ((v: number) => format.number(v, { notation: "compact" }));
  const longestTick = Math.max(...ticks.map((v) => textOf(v).length));
  const padLeft = Math.max(AXIS_MIN_WIDTH, Math.ceil(longestTick * AXIS_CHAR_WIDTH) + AXIS_GAP);

  const plotH = Math.max(0, height - PAD.top - PAD.bottom);
  const plotW = Math.max(0, width - padLeft - PAD.right);
  const n = points.length;
  const x = (i: number) => padLeft + (n <= 1 ? plotW / 2 : (plotW * (i + 0.5)) / n);
  const y = (v: number) => PAD.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  const path = (pick: (p: SchedulePoint) => number | null) => {
    let d = "";
    let pen = false;
    points.forEach((p, i) => {
      const v = pick(p);
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const every = n === 0 ? 1 : Math.max(1, Math.ceil(32 / Math.max(1, plotW / n)));

  return (
    <div className="flex h-full w-full flex-col gap-1">
      <ul
        aria-hidden="true"
        className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
        style={{ paddingInlineStart: padLeft }}
      >
        <li className="inline-flex items-center gap-1.5">
          <svg width={18} height={8} className="shrink-0 overflow-visible">
            <line x1={0} x2={18} y1={4} y2={4} className="stroke-mark" strokeWidth={2} />
            <circle cx={9} cy={4} r={3} className="fill-mark" />
          </svg>
          {actualLabel}
        </li>
        <li className="inline-flex items-center gap-1.5">
          <svg width={18} height={8} className="shrink-0 overflow-visible">
            <line
              x1={0}
              x2={18}
              y1={4}
              y2={4}
              className="stroke-muted-foreground"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
          </svg>
          {expectedLabel}
        </li>
      </ul>
      <div ref={ref} className="min-h-0 w-full flex-1">
        {width > 0 && height > 0 ? (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={label}
            {...(describedBy ? { "aria-describedby": describedBy } : {})}
            className="block font-numeric text-xs tabular-nums"
          >
            {ticks.map((v) => (
              <g key={v}>
                <line
                  x1={padLeft}
                  x2={width - PAD.right}
                  y1={y(v)}
                  y2={y(v)}
                  className={v === 0 ? "stroke-border" : "stroke-border/60"}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y(v) + 4}
                  textAnchor="end"
                  className="fill-muted-foreground"
                >
                  {textOf(v)}
                </text>
              </g>
            ))}
            {points.map((p, i) =>
              i % every === 0 ? (
                <text
                  key={p.key}
                  x={x(i)}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-muted-foreground"
                >
                  {p.label}
                </text>
              ) : null,
            )}
            <path
              d={path((p) => p.expected)}
              fill="none"
              className="stroke-muted-foreground"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
            <path d={path((p) => p.actual)} fill="none" className="stroke-mark" strokeWidth={2} />
            {points.map((p, i) =>
              p.actual === null ? null : (
                <circle
                  key={p.key}
                  cx={x(i)}
                  cy={y(p.actual)}
                  r={3.5}
                  className="fill-mark stroke-background"
                  strokeWidth={1.5}
                />
              ),
            )}
          </svg>
        ) : null}
      </div>
    </div>
  );
}
