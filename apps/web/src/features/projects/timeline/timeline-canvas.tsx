import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useRouter } from "@tanstack/react-router";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal, flushSync } from "react-dom";

import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { holdRealtimeUpdates } from "@/app/realtime/stream";
import { useSession } from "@/app/session";
import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import type { TimelineProject } from "@/features/projects/timeline/project-timeline";
import type { TimelineActions, TimelineKit } from "@/features/projects/timeline/timeline-bar";
import {
  CHUNK_DAYS,
  showOnTimelines,
  type TimelineScope,
} from "@/features/projects/timeline/timeline-cache";
import { NEW_TASK_DAYS } from "@/features/projects/timeline/timeline-dates";
import { dateAt, dayNo, type TimelineScale } from "@/features/projects/timeline/timeline-days";
import { TimelineGroupSection } from "@/features/projects/timeline/timeline-group";
import { TimelineHead, TimelineLines } from "@/features/projects/timeline/timeline-head";
import { useTimelineLabels } from "@/features/projects/timeline/timeline-labels";
import {
  layoutGroups,
  NO_PIC,
  rowKey,
  type TimelineGroup,
  type TimelineGroupBy,
  type TimelineRow,
} from "@/features/projects/timeline/timeline-rows";
import {
  createTimelineScroll,
  type Landing,
  type TimelineView,
} from "@/features/projects/timeline/timeline-scroll";
import { recallTimeline, rememberTimeline } from "@/features/projects/timeline/timeline-session";
import { TimelineToolbar } from "@/features/projects/timeline/timeline-toolbar";
import { UndatedPanel } from "@/features/projects/timeline/undated-panel";
import { useTimelineChanges } from "@/features/projects/timeline/use-timeline-changes";
import { useTimelineDrag } from "@/features/projects/timeline/use-timeline-drag";
import type { TimelineTasks } from "@/features/projects/timeline/use-timeline-tasks";
import { historyKeyOf } from "@/features/tasks/board/board-memory";
import { createAddDraft } from "@/features/tasks/calendar/add-draft";
import { BarMenu, type Asked } from "@/features/tasks/calendar/bar-menu";
import { detailAsTask } from "@/features/tasks/calendar/calendar-cache";
import { boxOf, cardIn, currentStopIn } from "@/features/tasks/calendar/calendar-dom";
import { useCreatedToast } from "@/features/tasks/calendar/use-created-toast";
import { openedFromBoard } from "@/features/tasks/opened-from";
import { taskQueryKey } from "@/features/tasks/queries";

const DRAWN_AROUND_X = 600;
const DRAWN_AROUND_Y = 400;
const LABEL_OUTSIDE = 320;
const FORM_WIDTH = 320;
const FORM_MARGIN = 10;

type KeptFocus = {
  taskId: string;
  group: string;
  near: readonly string[];
  held: Element | null;
  standIn: Element | null;
};

const drawnDays = ({ start, end, left, width, px }: TimelineView) => ({
  from: Math.max(start, start + Math.floor((left - DRAWN_AROUND_X) / px)),
  to: Math.min(end, start + Math.ceil((left + width + DRAWN_AROUND_X) / px)),
});

export default function TimelineCanvas({
  project,
  scope,
  narrowed,
  canAdd,
  scale,
  date,
  today,
  landing,
  loaded,
  status,
  onRange,
  onRest,
  onScale,
  onGroupBy,
}: {
  project: TimelineProject;
  scope: TimelineScope;
  narrowed: boolean;
  canAdd: boolean;
  scale: TimelineScale;
  date: string | undefined;
  today: string;
  landing: Landing;
  loaded: TimelineTasks;
  status: ReactNode;
  onRange: (from: number, to: number) => void;
  onRest: (date: string | undefined) => void;
  onScale: (scale: TimelineScale) => void;
  onGroupBy: (groupBy: TimelineGroupBy) => void;
}) {
  const { t } = useLingui();
  const router = useRouter();
  const announceCreated = useCreatedToast(project.name);
  const queryClient = useQueryClient();
  const viewerId = useSession().me?.user.id;
  const labels = useTimelineLabels(today);
  const { groupBy } = scope;
  const now = dayNo(today);

  const [recalled] = useState(() => recallTimeline(project.id, router.state.location.state));
  const [folded, setFolded] = useState<readonly string[]>(recalled?.folded ?? []);
  const [panel, setPanel] = useState(recalled?.panel ?? false);
  const [cursor, setCursor] = useState<string | null>(recalled?.opened ?? null);
  const [adding, setAdding] = useState<{ group: string; day: number } | null>(null);
  const [asked, setAsked] = useState<(Asked & { key: string }) | null>(null);
  const [draft] = useState(() => createAddDraft());
  const [restDay, setRestDay] = useState(landing.day);
  const changes = useTimelineChanges(scope);

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scroll] = useState(() =>
    createTimelineScroll({ scale, today: now, landing, spot: recalled?.spot ?? null }),
  );
  const view = useSyncExternalStore(scroll.subscribe, scroll.view);
  const { px, start, end, side, lane, head } = view;
  const drawn = drawnDays(view);

  const drag = useTimelineDrag({
    rootRef,
    scrollRef,
    scroll,
    drop: (task, dates) => {
      const latest = loaded.tasks.find(({ id }) => id === task.id) ?? task;
      return changes.changeDates(latest, { start_date: dates.start, due_date: dates.due });
    },
    openMenu: (row) => {
      const card = barStop(row.key);
      if (card) ask(row.task, row.key, card);
    },
  });
  const { lifted, placed, ghostRef } = drag;
  const holding = lifted !== null || changes.busy.length > 0;
  useEffect(() => (holding ? holdRealtimeUpdates() : undefined), [holding]);

  const tasks = placed
    ? loaded.tasks.map((task) =>
        task === placed.task
          ? { ...task, start_date: placed.dates.start, due_date: placed.dates.due }
          : task,
      )
    : loaded.tasks;
  const prefix = `${groupBy}:`;
  const groups = layoutGroups({
    groups: loaded.groups,
    rowOf: loaded.rows,
    tasks,
    by: groupBy,
    folded: folded.flatMap((key) => (key.startsWith(prefix) ? [key.slice(prefix.length)] : [])),
    canAdd,
  });
  const lastGroup = groups.at(-1);
  const lanes = lastGroup ? lastGroup.top + lastGroup.height : 0;
  const rows = groups.flatMap((group) => group.rows);

  const x = (day: number) => (day - start) * px;
  const isLifted = (key: string) => lifted !== null && "key" in lifted && lifted.key === key;
  const isDrawn = (row: TimelineRow) => {
    if (row.key === cursor || isLifted(row.key)) return true;
    const top = head + row.at * lane;
    return (
      top + lane > view.top - DRAWN_AROUND_Y &&
      top < view.top + view.height + DRAWN_AROUND_Y &&
      x(row.to + 1) + LABEL_OUTSIDE > view.left - DRAWN_AROUND_X &&
      x(row.from) < view.left + view.width + DRAWN_AROUND_X
    );
  };
  const isInView = (row: TimelineRow) =>
    row.at * lane >= view.top &&
    (row.at + 1) * lane + head <= view.top + view.height &&
    x(row.to + 1) > view.left &&
    x(row.from) < view.left + view.width - side;
  const stops = rows.filter(isDrawn);
  const current = rows.some(({ key }) => key === cursor)
    ? cursor
    : ((stops.find(isInView) ?? stops[0])?.key ?? null);

  function barStop(key: string | null) {
    return key
      ? (rootRef.current?.querySelector<HTMLElement>(`[data-stop="${CSS.escape(key)}"]`) ?? null)
      : null;
  }
  const addButton = (group: string) =>
    rootRef.current?.querySelector<HTMLElement>(`[data-new="${CSS.escape(group)}"]`) ?? null;
  const stopFor = (taskId: string, key: string) =>
    barStop(key) ?? cardIn(rootRef.current, taskId) ?? currentStopIn(rootRef.current);
  function ask(
    task: Task,
    key: string,
    from: Parameters<typeof boxOf>[0] | null,
    kind: Asked["kind"] = "menu",
  ) {
    setAsked((before) => ({
      taskId: task.id,
      key,
      kind,
      open: true,
      box: from ? boxOf(from) : (before?.box ?? boxOf({ x: 0, y: 0 })),
      back: {
        get current() {
          return stopFor(task.id, key);
        },
      },
    }));
  }
  const kept = useRef<KeptFocus | null>(null);
  const keepFocus = (
    taskId: string,
    key: string,
    held: Element | null,
    standIn: Element | null = null,
  ) => {
    const at = rows.findIndex((row) => row.key === key);
    const near = at < 0 ? [] : [rows[at + 1], rows[at - 1]].flatMap((row) => row?.key ?? []);
    kept.current = { taskId, group: key.slice(0, key.lastIndexOf("/")), near, held, standIn };
  };
  useLayoutEffect(() => {
    const wanted = kept.current;
    if (!wanted) return;
    const own = rows.find((row) => row.task.id === wanted.taskId && isInView(row));
    if (wanted.standIn && wanted.standIn === document.activeElement) {
      const stop = barStop(own?.key ?? null);
      if (!stop) return;
      wanted.held = stop;
      wanted.standIn = null;
      stop.focus({ preventScroll: true });
      return;
    }
    if (document.activeElement !== document.body) return;
    if (wanted.held?.isConnected) {
      kept.current = null;
      return;
    }
    const stop =
      [own?.key, ...wanted.near].map((key) => barStop(key ?? null)).find(Boolean) ??
      currentStopIn(rootRef.current) ??
      addButton(wanted.group);
    wanted.held = stop;
    stop?.focus({ preventScroll: true });
  });

  useLayoutEffect(() => {
    const element = scrollRef.current;
    return element ? scroll.attach(element) : undefined;
  }, [scroll]);
  useLayoutEffect(() => scroll.rescale(scale, date !== undefined), [scroll, scale, date]);
  useLayoutEffect(() => scroll.placeAfterDraw(), [scroll, start, px]);
  const sentDate = useRef(date);
  const [pathname] = useState(() => router.state.location.pathname);
  useLayoutEffect(() => {
    scroll.listen({
      isPressing: drag.isPressing,
      onRest: (day, atToday) => {
        if (router.latestLocation.pathname !== pathname) return;
        const next = atToday ? undefined : dateAt(day);
        setRestDay(day);
        if (sentDate.current === next) return;
        sentDate.current = next;
        onRest(next);
      },
    });
  });
  useLayoutEffect(() => {
    if (sentDate.current === date) return;
    sentDate.current = date;
    if (date) scroll.goTo(dayNo(date));
    else scroll.goToday();
  }, [scroll, date]);
  const { from: firstDrawn, to: lastDrawn } = drawn;
  useEffect(() => {
    if (view.width > 0) onRange(firstDrawn, lastDrawn);
  }, [onRange, firstDrawn, lastDrawn, view.width]);

  const entry = useLocation({
    select: (l) => (l.pathname === pathname ? historyKeyOf(l.state) : null),
  });
  const opened = useRef<string | null>(null);
  const lastEntry = useRef(entry ?? "");
  const remember = useRef(() => {});
  useLayoutEffect(() => {
    if (entry !== null) lastEntry.current = entry;
    remember.current = () =>
      rememberTimeline(project.id, {
        entry: lastEntry.current,
        spot: scroll.spot(),
        opened: opened.current,
        folded,
        panel,
      });
  });
  useLayoutEffect(() => {
    const element = scrollRef.current;
    return () => {
      if (element) remember.current();
    };
  }, []);
  useLayoutEffect(() => {
    const key = recalled?.opened;
    if (!key) return;
    const taskId = key.slice(key.lastIndexOf("/") + 1);
    const detail = queryClient.getQueryData<TaskDetail>(taskQueryKey(taskId));
    if (detail) showOnTimelines(queryClient, detailAsTask(detail, { parent: null }));
    return claimNavigationFocus(() => {
      const root = rootRef.current;
      return (
        root?.querySelector<HTMLElement>(`[data-stop="${CSS.escape(key)}"]`) ?? cardIn(root, taskId)
      );
    });
  }, [recalled, queryClient]);

  const goToRow = (row: TimelineRow) => {
    flushSync(() => setCursor(row.key));
    scroll.reveal(row.from, row.to, row.at);
    barStop(row.key)?.focus({ preventScroll: true });
  };
  const openAdd = (group: TimelineGroup, day: number) => {
    draft.askFocus();
    setAdding({ group: group.key, day });
    scroll.reveal(day, day, group.top + group.height - 1);
  };
  const closeAdd = (group: string, back: boolean) => {
    setAdding(null);
    draft.clear();
    if (!back) return;
    requestAnimationFrame(() => addButton(group)?.focus({ preventScroll: true }));
  };
  const create = async (group: TimelineGroup, day: number, title: string): Promise<boolean> => {
    const task = await changes.create({
      division_id: scope.divisionId,
      project_id: project.id,
      title,
      start_date: dateAt(day),
      due_date: dateAt(day + NEW_TASK_DAYS - 1),
      status: group.status ?? "todo",
      assignee_ids: groupBy === "assignee" && group.key !== NO_PIC ? [group.key] : [],
    });
    if (!task) return false;
    const key = rowKey(group.key, task.id);
    setAdding(null);
    setCursor(key);
    if (narrowed) announceCreated(task);
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      const own = barStop(key) ?? cardIn(rootRef.current, task.id);
      const stop = own ?? currentStopIn(rootRef.current) ?? addButton(group.key);
      stop?.focus({ preventScroll: true });
      keepFocus(task.id, key, stop, own ? null : stop);
    });
    return true;
  };

  const latest = useRef<Omit<TimelineActions, "reach">>(null as never);
  const [actions] = useState<TimelineActions>(() => ({
    open: (...args) => latest.current.open(...args),
    finish: (...args) => latest.current.finish(...args),
    finishRow: (...args) => latest.current.finishRow(...args),
    grab: (...args) => latest.current.grab(...args),
    carry: (...args) => latest.current.carry(...args),
    takeSwallowedClick: (clicks) => latest.current.takeSwallowedClick(clicks),
    isPressing: () => latest.current.isPressing(),
    ask: (...args) => latest.current.ask(...args),
    step: (...args) => latest.current.step(...args),
    reach: setCursor,
  }));
  useLayoutEffect(() => {
    latest.current = {
      open: (taskId, key) => {
        opened.current = key ?? asked?.key ?? rowKey("", taskId);
        remember.current();
      },
      finish: (task, action) => {
        const key = asked?.key ?? "";
        keepFocus(task.id, key, barStop(key));
        changes.finish(task, action);
      },
      finishRow: ({ task, key }, action) => {
        keepFocus(task.id, key, document.activeElement);
        changes.finish(task, action);
      },
      grab: drag.begin.bar,
      carry: drag.begin.undated,
      takeSwallowedClick: drag.takeSwallowedClick,
      isPressing: drag.isPressing,
      ask,
      step: (event, row) => {
        if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
        const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!by) return;
        event.preventDefault();
        const next = rows[rows.findIndex(({ key }) => key === row.key) + by];
        if (next) goToRow(next);
      },
    };
  });
  const kit: TimelineKit = {
    actions,
    labels,
    today,
    byPic: groupBy === "assignee",
    viewerId,
    cardState: openedFromBoard(project.name),
  };

  const range = adding ? { from: adding.day, to: adding.day + NEW_TASK_DAYS - 1 } : drag.range;
  const waiting = loaded.error
    ? []
    : Array.from(
        { length: Math.floor(drawn.to / CHUNK_DAYS) - Math.floor(drawn.from / CHUNK_DAYS) + 1 },
        (_, i) => Math.floor(drawn.from / CHUNK_DAYS) + i,
      )
        .filter((chunk) => !loaded.ready.includes(chunk))
        .map((chunk) => ({ from: chunk * CHUNK_DAYS, to: (chunk + 1) * CHUNK_DAYS - 1 }));
  const time = { view, drawn, today: now, finish: dayNo(project.finish_date), lit: range };
  const formWidth = Math.min(FORM_WIDTH, view.width - side - FORM_MARGIN);
  const formLeft = (day: number) =>
    side +
    Math.max(view.left, Math.min(x(day), view.left + view.width - side - formWidth - FORM_MARGIN));
  const askedTask = asked
    ? (tasks.find(({ id }) => id === asked.taskId) ?? changes.undated(asked.taskId))
    : undefined;
  const closeAsked = (kind: Asked["kind"]) =>
    setAsked((q) => (q?.kind === kind ? { ...q, open: false } : q));
  const carried = lifted !== null && "undated" in lifted ? lifted.undated : null;

  return (
    <div className="tl" ref={rootRef} data-scale={view.scale} data-project-timeline="">
      <TimelineToolbar
        scale={scale}
        groupBy={groupBy}
        announced={labels.at(view.scale, restDay)}
        undated={loaded.undatedTotal}
        panel={panel}
        onTurn={scroll.turn}
        onToday={scroll.goToday}
        onScale={(next) => {
          setAsked(null);
          onScale(next);
        }}
        onGroupBy={(next) => {
          setAsked(null);
          if (!draft.hasText()) setAdding(null);
          onGroupBy(next);
        }}
        onPanel={() => setPanel((shown) => !shown)}
      />
      <div className="tl-frame">
        <div className="cal-status">{status}</div>
        <div className="tl-scroll" ref={scrollRef}>
          <div
            className="tl-canvas"
            style={{ width: side + (end - start) * px, height: head + lanes * lane }}
          >
            <TimelineHead {...time} labels={labels} />
            <TimelineLines {...time} waiting={waiting} />
            <div className="tl-rail" aria-hidden="true">
              <div />
            </div>
            {groups.map((group) => (
              <TimelineGroupSection
                key={`${groupBy}:${group.key}`}
                group={group}
                rows={group.rows.filter(isDrawn)}
                view={view}
                kit={kit}
                current={current}
                busy={changes.busy}
                asked={asked?.open ? asked.key : null}
                isLifted={isLifted}
                adding={
                  adding?.group === group.key
                    ? { asked: adding, left: formLeft(adding.day), width: formWidth, range: range! }
                    : null
                }
                draft={draft}
                onFold={() =>
                  setFolded((keys) => {
                    const key = prefix + group.key;
                    return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
                  })
                }
                onAdd={(clientX) =>
                  openAdd(group, clientX === null ? scroll.addDay() : scroll.dayAt(clientX))
                }
                onCreate={(title) =>
                  adding ? create(group, adding.day, title) : Promise.resolve(false)
                }
                onCloseAdd={(back) => closeAdd(group.key, back)}
              />
            ))}
          </div>
        </div>
        {panel ? (
          <UndatedPanel
            scope={scope}
            total={loaded.undatedTotal}
            kit={kit}
            busy={changes.busy}
            carried={carried?.id ?? null}
            onClose={() => {
              setPanel(false);
              rootRef.current?.querySelector<HTMLElement>("[data-undated-toggle]")?.focus();
            }}
          />
        ) : null}
      </div>
      {asked && askedTask ? (
        <BarMenu
          asked={asked}
          task={askedTask}
          kit={kit}
          busy={changes.busy.includes(askedTask.id)}
          onClose={closeAsked}
          onDue={() => ask(askedTask, asked.key, barStop(asked.key), "due")}
          onPick={(due) => {
            closeAsked("due");
            changes.changeDates(askedTask, { start_date: askedTask.start_date, due_date: due });
          }}
        />
      ) : null}
      {carried
        ? createPortal(
            <div ref={ghostRef} className="tl-ghost" aria-hidden="true">
              {carried.title}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
