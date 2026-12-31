import type { RefObject } from "react";

import type { CalendarKit } from "@/features/tasks/calendar/calendar-bar";
import type { CalendarScale } from "@/features/tasks/calendar/calendar-dates";
import { toneOf } from "@/features/tasks/calendar/calendar-labels";
import { BarMarks } from "@/features/tasks/calendar/calendar-marks";
import type { Lifted } from "@/features/tasks/calendar/use-bar-drag";

export function BarGhost({
  lifted,
  kit: { today, own, weekly },
  scale,
  ghostRef,
}: {
  lifted: Lifted;
  kit: CalendarKit;
  scale: CalendarScale;
  ghostRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={ghostRef}
      className="cal-bar cal-ghost"
      data-scale={scale}
      data-tone={toneOf(lifted.task, today)}
      data-starts=""
      data-ends=""
      aria-hidden="true"
      style={{ width: lifted.width, height: lifted.height }}
    >
      <span className="cal-hit">
        <BarMarks task={lifted.task} today={today} own={own} weekly={weekly} />
      </span>
    </div>
  );
}
