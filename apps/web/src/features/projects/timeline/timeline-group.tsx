import { useLingui } from "@lingui/react/macro";
import { ChevronRightIcon, PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TimelineAdd } from "@/features/projects/timeline/timeline-add";
import { TimelineBar, type TimelineKit } from "@/features/projects/timeline/timeline-bar";
import type { TimelineGroup, TimelineRow } from "@/features/projects/timeline/timeline-rows";
import type { TimelineView } from "@/features/projects/timeline/timeline-scroll";
import type { DayRange } from "@/features/projects/timeline/use-timeline-drag";
import type { AddDraftStore } from "@/features/tasks/calendar/add-draft";
import { initialsOf } from "@/shared/lib/initials";

export type AddingHere = { asked: object; left: number; width: number; range: DayRange };

export function TimelineGroupSection({
  group,
  rows,
  view,
  kit,
  current,
  busy,
  asked,
  isLifted,
  adding,
  draft,
  onFold,
  onAdd,
  onCreate,
  onCloseAdd,
}: {
  group: TimelineGroup;
  rows: readonly TimelineRow[];
  view: TimelineView;
  kit: TimelineKit;
  current: string | null;
  busy: readonly string[];
  asked: string | null;
  isLifted: (key: string) => boolean;
  adding: AddingHere | null;
  draft: AddDraftStore;
  onFold: () => void;
  onAdd: (clientX: number | null) => void;
  onCreate: (title: string) => Promise<boolean>;
  onCloseAdd: (back: boolean) => void;
}) {
  const { t } = useLingui();
  const { lane, px, side, start, left } = view;
  const name = kit.labels.group(group);
  const x = (day: number) => (day - start) * px;
  const range = adding ? kit.labels.range(adding.range.from, adding.range.to) : "";
  return (
    <section
      className="tl-group"
      aria-label={name}
      data-group={group.key}
      style={{ height: group.height * lane }}
    >
      <div className="tl-side">
        <h3>
          <button type="button" className="tl-fold" aria-expanded={!group.folded} onClick={onFold}>
            <ChevronRightIcon className="tl-chevron" aria-hidden="true" />
            {group.assignee ? (
              <span className="cal-avatar" aria-hidden="true">
                {initialsOf(group.assignee.name)}
              </span>
            ) : null}
            <span className="tl-name" title={name}>
              {name}
            </span>
            <span className="tl-count">{group.total}</span>
          </button>
          {group.adds ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="shrink-0 pointer-coarse:size-11"
              data-new={group.key}
              aria-label={t`Create task, ${name}`}
              title={t`Create task`}
              onClick={() => onAdd(null)}
            >
              <PlusIcon aria-hidden="true" />
            </Button>
          ) : null}
        </h3>
      </div>
      {group.adds ? (
        <div className="tl-empty" aria-hidden="true" onClick={(e) => onAdd(e.clientX)} />
      ) : null}
      <div role="list" className="contents">
        {rows.map((row) => (
          <TimelineBar
            key={row.key}
            row={row}
            top={(row.at - group.top) * lane}
            left={side + x(row.from)}
            width={(row.to - row.from + 1) * px}
            hidden={Math.max(0, left - x(row.from))}
            kit={kit}
            current={row.key === current}
            busy={busy.includes(row.task.id)}
            lifted={isLifted(row.key)}
            asked={asked === row.key}
          />
        ))}
      </div>
      {adding ? (
        <div className="tl-slot" style={{ top: (group.height - 1) * lane, left: adding.left }}>
          <TimelineAdd
            place={`${name}, ${range}`}
            width={adding.width}
            asked={adding.asked}
            draft={draft}
            onCreate={onCreate}
            onClose={onCloseAdd}
          />
        </div>
      ) : null}
    </section>
  );
}
