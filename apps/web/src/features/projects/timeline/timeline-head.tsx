import { useLingui } from "@lingui/react/macro";

import { periodCells, unitCells } from "@/features/projects/timeline/timeline-dates";
import { dateAt } from "@/features/projects/timeline/timeline-days";
import type { TimelineLabels } from "@/features/projects/timeline/timeline-labels";
import type { TimelineView } from "@/features/projects/timeline/timeline-scroll";
import type { DayRange } from "@/features/projects/timeline/use-timeline-drag";

type HeadProps = {
  view: TimelineView;
  drawn: DayRange;
  today: number;
  finish: number;
  lit: DayRange | null;
};

export function TimelineHead({
  view,
  drawn,
  today,
  finish,
  lit,
  labels,
}: HeadProps & { labels: TimelineLabels }) {
  const { t } = useLingui();
  const { scale, px, side, start } = view;
  const x = (day: number) => side + (day - start) * px;
  const finishDate = labels.date(dateAt(finish));
  const finishLabel = t`Project finish date: ${finishDate}`;
  return (
    <div className="tl-head">
      <div className="tl-corner" />
      {periodCells(scale, drawn.from, drawn.to).map((cell) => (
        <span
          key={`period-${cell.from}`}
          className="tl-period"
          style={{ left: x(cell.from), width: (cell.to - cell.from) * px }}
        >
          <span>{labels.period(scale, cell)}</span>
        </span>
      ))}
      {unitCells(scale, drawn.from, drawn.to).map((cell) => (
        <span
          key={`unit-${cell.from}`}
          className="tl-unit"
          data-today={(scale === "week" && cell.from === today) || undefined}
          style={{ left: x(cell.from), width: (cell.to - cell.from) * px }}
        >
          {labels.unit(scale, cell)}
        </span>
      ))}
      <span className="tl-dot" style={{ left: x(today) + px / 2 }} />
      {finish >= drawn.from && finish < drawn.to ? (
        <span
          className="tl-flag"
          role="img"
          title={finishLabel}
          aria-label={finishLabel}
          style={{ left: x(finish + 1) }}
        />
      ) : null}
      {lit ? (
        <span
          className="tl-lit"
          data-range=""
          style={{ left: x(lit.from), minWidth: (lit.to - lit.from + 1) * px }}
        >
          {labels.range(lit.from, lit.to)}
        </span>
      ) : null}
    </div>
  );
}

export function TimelineLines({
  view,
  drawn,
  today,
  finish,
  lit,
  waiting,
}: HeadProps & { waiting: readonly DayRange[] }) {
  const { scale, px, side, start } = view;
  const x = (day: number) => (day - start) * px;
  return (
    <div className="tl-lines" aria-hidden="true" style={{ left: side }}>
      {waiting.map(({ from, to }) => (
        <span
          key={from}
          className="tl-wait"
          style={{ left: x(from), width: (to - from + 1) * px }}
        />
      ))}
      {scale === "quarter"
        ? unitCells(scale, drawn.from, drawn.to).map((cell) => (
            <span key={cell.from} className="tl-month" style={{ left: x(cell.from) }} />
          ))
        : null}
      {lit ? (
        <span
          className="tl-over"
          style={{ left: x(lit.from), width: (lit.to - lit.from + 1) * px }}
        />
      ) : null}
      <span className="tl-now" style={{ left: x(today) + px / 2 }} />
      {finish >= drawn.from && finish < drawn.to ? (
        <span className="tl-due" style={{ left: x(finish + 1) }} />
      ) : null}
    </div>
  );
}
