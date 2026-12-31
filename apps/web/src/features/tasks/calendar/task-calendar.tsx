import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import type { Task } from "@/api/generated/model/task";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { holdRealtimeUpdates } from "@/app/realtime/stream";
import { useSession } from "@/app/session";
import { historyKeyOf } from "@/features/tasks/board/board-memory";
import { createAddDraft } from "@/features/tasks/calendar/add-draft";
import { BarGhost } from "@/features/tasks/calendar/bar-ghost";
import { BarMenu, type Asked } from "@/features/tasks/calendar/bar-menu";
import "@/features/tasks/calendar/calendar.css";
import type {
  CalendarActions,
  CalendarKit,
  MenuPlace,
} from "@/features/tasks/calendar/calendar-bar";
import {
  chunkOf,
  chunksOf,
  detailAsTask,
  showOnCalendars,
  type CalendarScope,
} from "@/features/tasks/calendar/calendar-cache";
import {
  addressSearchOf,
  clampWeek,
  daysOfWeek,
  firstWeekOf,
  mondayAt,
  monthAfter,
  monthForWeek,
  monthGrid,
  monthOf,
  monthsInWeek,
  placeOf,
  searchOfPlace,
  shownDay,
  startOf,
  weekForMonth,
  weekNo,
  type CalendarPlace,
  type CalendarScale,
} from "@/features/tasks/calendar/calendar-dates";
import {
  boxOf,
  cardIn,
  currentStopIn,
  formRoom,
  noBox,
} from "@/features/tasks/calendar/calendar-dom";
import { CalendarGrid } from "@/features/tasks/calendar/calendar-grid";
import { stepBetweenStops } from "@/features/tasks/calendar/calendar-keys";
import { useCalendarLabels } from "@/features/tasks/calendar/calendar-labels";
import { createPlanner, overlaps } from "@/features/tasks/calendar/calendar-layout";
import {
  addressOf,
  keepCalendarScale,
  noteCalendarPlace,
  recallCalendar,
  rememberCalendar,
} from "@/features/tasks/calendar/calendar-session";
import { CalendarStatus } from "@/features/tasks/calendar/calendar-status";
import { CalendarToolbar } from "@/features/tasks/calendar/calendar-toolbar";
import { ADD_LANE, MORE_LANE, type Adding } from "@/features/tasks/calendar/calendar-week";
import { createMonthScroll, type Landing, type Rest } from "@/features/tasks/calendar/month-scroll";
import { PhoneMonth } from "@/features/tasks/calendar/phone-month";
import { useBarDrag } from "@/features/tasks/calendar/use-bar-drag";
import { useCalendarChanges } from "@/features/tasks/calendar/use-calendar-changes";
import { useCalendarTasks } from "@/features/tasks/calendar/use-calendar-tasks";
import { useCreatedToast } from "@/features/tasks/calendar/use-created-toast";
import { hasTaskFilters, type TaskFilters } from "@/features/tasks/filters/filter-model";
import { openedFromBoard } from "@/features/tasks/opened-from";
import { taskQueryKey } from "@/features/tasks/queries";
import type { WorkViewId } from "@/features/tasks/work-views/model";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const routeApi = getRouteApi("/_app/tasks/");
const DEFAULT_SLOTS = 4;
const lanes = { add: ADD_LANE, more: MORE_LANE };

function monthLanding(place: CalendarPlace, since: boolean, today: string): Landing {
  const month = place.scale === "month" ? place.month : monthOf(mondayAt(place.week));
  const start = { week: place.week, offset: 0, month };
  return !since && month === monthOf(today) ? { ...start, show: weekNo(today) } : start;
}

export default function TaskCalendar({
  divisionId,
  view,
  filters,
}: {
  divisionId: string;
  view: WorkViewId;
  filters: TaskFilters;
}) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const viewerId = useSession().me?.user.id;
  const today = todayInZone(useOrgTimeZone());
  const thisWeek = weekNo(today);
  const phone = useIsMobile();
  const own = view === "assigned";
  const place = placeOf(search, today);
  const weekly = place.scale === "week";
  const live = !phone && !weekly;
  const address = addressOf(addressSearchOf(search));
  const scope: CalendarScope = { divisionId, filters, withSubtasks: own };
  const identity = [divisionId, view, filters];

  const [recalled] = useState(() => {
    const known = recallCalendar(identity, router.state.location.state);
    return known?.address === address ? known : null;
  });
  const [shownView, setShownView] = useState(view);
  const [expanded, setExpanded] = useState<readonly string[]>(recalled?.expanded ?? []);
  const [pinned, setPinned] = useState<string | null>(
    recalled?.opened?.taskId ?? recalled?.pinned ?? null,
  );
  const [cursor, setCursor] = useState<string | null>(recalled?.opened?.segment ?? null);
  const [draft] = useState(() => createAddDraft(recalled?.adding?.title));
  const [adding, setAdding] = useState<Adding | null>(
    recalled?.adding ? { date: recalled.adding.date, low: 0, high: 0 } : null,
  );
  const [asked, setAsked] = useState<Asked | null>(null);
  const [focusedWeek, setFocusedWeek] = useState<number | null>(null);
  const changes = useCalendarChanges(scope);
  const announceCreated = useCreatedToast();
  const { due: _due, ...calendarFilters } = filters;
  const narrowed = hasTaskFilters(
    view === "all"
      ? calendarFilters
      : { ...calendarFilters, followed: undefined, ...(own ? { pic: undefined } : {}) },
  );
  if (shownView !== view) {
    setShownView(view);
    setExpanded([]);
    setPinned(null);
    setCursor(null);
    setAdding(null);
    setAsked(null);
  }

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const weekTop = useRef(weekly || phone ? (recalled?.top ?? 0) : 0);
  const sent = useRef({ address, live, seen: recalled?.seenMonth ?? false });
  const seenMonth = useRef<string | null>(null);
  const shown = useRef({ scale: place.scale, week: place.week });

  const show = (next: CalendarPlace, day?: string) =>
    void navigate({
      to: ".",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        ...searchOfPlace(next),
        day,
      })) as never,
      replace: true,
      resetScroll: false,
    });

  const [scroll] = useState(() =>
    createMonthScroll(
      recalled?.spot ?? monthLanding(place, Boolean(search.since), today),
      thisWeek,
    ),
  );
  const {
    geometry,
    month: leading,
    range,
    rest,
  } = useSyncExternalStore(scroll.subscribe, scroll.view);

  const slots = live ? (geometry.size?.slots ?? DEFAULT_SLOTS) : DEFAULT_SLOTS;
  const period = place.scale === "week" ? null : live ? leading : place.month;
  const phoneDays = period ? monthGrid(period) : daysOfWeek(place.week);
  const phoneDay = shownDay(phoneDays, search.day, today, period);
  const wanted = live
    ? chunksOf(range[0], range[1])
    : weekly
      ? chunksOf(place.week - 1, place.week + 1)
      : chunksOf(weekNo(phoneDays[0]!), weekNo(phoneDays.at(-1)!));

  const leaveAdd = () =>
    setAdding((now) =>
      now && draft.hasText() ? { ...now, low: 0, high: DEFAULT_SLOTS - 3 } : null,
    );
  const turn = (by: 1 | -1) => {
    leaveAdd();
    if (place.scale === "week") return show({ scale: "week", week: clampWeek(place.week + by) });
    const month = monthAfter(live ? scroll.heading() : place.month, by);
    if (live) return scroll.go({ week: firstWeekOf(month), offset: 0, month }, true);
    show({ scale: "month", month, week: firstWeekOf(month) });
  };

  const taskOf = (taskId: string) => tasksRef.current.find((task) => task.id === taskId);
  const tasksRef = useRef<readonly Task[]>([]);
  const keep = (taskId: string) => {
    setPinned(taskId);
    requestAnimationFrame(() => {
      const segment = cardIn(rootRef.current, taskId)?.dataset["stop"];
      if (segment) setCursor(segment);
    });
  };
  const askFor = (task: Task, from: MenuPlace | null, kind: Asked["kind"] = "menu") =>
    setAsked({
      taskId: task.id,
      kind,
      open: true,
      box: from ? boxOf(from) : (asked?.box ?? noBox),
      back: {
        get current() {
          return cardIn(rootRef.current, task.id) ?? currentStopIn(rootRef.current);
        },
      },
    });

  const markPlace = () => {
    const top = scrollRef.current?.scrollTop ?? 0;
    const spot = live ? scroll.spot() : null;
    const { week } = place;
    return () => {
      if (spot) return scroll.go(spot);
      weekTop.current = top;
      if (shown.current.week !== week) show({ scale: "week", week });
      else if (scrollRef.current) scrollRef.current.scrollTop = top;
    };
  };
  const drag = useBarDrag({
    rootRef,
    scrollRef,
    markPlace,
    turn: weekly && !phone ? turn : null,
    drop: (task, start, due) => {
      const now = taskOf(task.id) ?? task;
      const changed = changes.changeDates(now, { start_date: start, due_date: due });
      if (changed) keep(task.id);
      return changed;
    },
    openMenu: (task) => {
      const card = cardIn(rootRef.current, task.id);
      if (card) askFor(task, card);
    },
  });
  const { lifted, ghostRef } = drag;
  const holding = lifted !== null || changes.busy.length > 0;
  useEffect(() => (holding ? holdRealtimeUpdates() : undefined), [holding]);

  const nearFocus = focusedWeek === null ? [] : [focusedWeek - 1, focusedWeek, focusedWeek + 1];
  const kept = [...nearFocus, ...(lifted ? [lifted.week] : [])];
  const loaded = useCalendarTasks(scope, wanted, live ? kept.map(chunkOf) : []);
  const { tasks } = loaded;
  useLayoutEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const planner = createPlanner(tasks, {
    slots,
    showAll: weekly,
    openWeeks: weekly ? [] : expanded.map(weekNo),
    pinned,
  });
  const { size } = geometry;
  const extra = new Map(
    live && size
      ? [...new Set(expanded.map(weekNo))].map((week) => {
          const full = Math.ceil(size.day + (planner(week).lanes + 1) * size.lane + 2);
          return [week, Math.max(0, full - size.row)] as const;
        })
      : [],
  );
  const extraKey = JSON.stringify([...extra]);
  useLayoutEffect(() => {
    scroll.setExtra(new Map(JSON.parse(extraKey) as [number, number][]));
  }, [scroll, extraKey]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!live || !element) return;
    return scroll.attach(element);
  }, [live, scroll]);
  useLayoutEffect(() => {
    if (live) scroll.settle(geometry);
  }, [live, scroll, geometry]);

  const onStop = (next: Rest) => {
    sent.current.seen = true;
    const to: CalendarPlace = { scale: "month", month: next.month, week: next.week };
    const nextAddress = addressOf(searchOfPlace(to));
    if (sent.current.address === nextAddress) return;
    if (router.latestLocation.pathname !== "/tasks") return;
    sent.current.address = nextAddress;
    show(to);
  };
  useLayoutEffect(() => {
    scroll.listen({ isPressing: drag.isPressing, onStop });
  });

  const landing = useRef(() => {});
  useLayoutEffect(() => {
    landing.current = () => {
      const { week } = shown.current;
      const { seen } = sent.current;
      const { first, last } = scroll.view().rest;
      const fromWeek = shown.current.scale === "week";
      if (fromWeek && seen && week >= first && week <= last) return scroll.go(scroll.spot());
      const to = monthLanding(place, Boolean(search.since), today);
      scroll.go(fromWeek && !search.since ? { ...to, show: week } : to);
    };
  });
  useLayoutEffect(() => {
    const was = sent.current;
    if (was.address === address && was.live === live) return;
    sent.current = { address, live, seen: was.seen };
    if (live) landing.current();
  }, [address, live]);
  const { scale, week } = place;
  useLayoutEffect(() => {
    const element = scrollRef.current;
    const was = shown.current;
    shown.current = { scale, week: scale === "week" ? week : was.week };
    if (live || !element) return;
    const same = was.scale === scale && (scale !== "week" || was.week === week);
    if (!same && !drag.isPressing() && weekTop.current === element.scrollTop) weekTop.current = 0;
    element.scrollTop = weekTop.current;
  }, [scale, week, live, drag]);
  useEffect(() => {
    if (period) seenMonth.current = period;
  }, [period]);
  useEffect(() => {
    noteCalendarPlace(placeOf(addressSearchOf(search), today));
  }, [search, today]);

  const [pathname] = useState(() => router.state.location.pathname);
  const entry = useLocation({
    select: (l) => (l.pathname === pathname ? historyKeyOf(l.state) : null),
  });
  const opened = useRef<{ taskId: string; segment: string | null } | null>(null);
  const position = useRef(() => {});
  const lastEntry = useRef(entry ?? "");
  useLayoutEffect(() => {
    if (entry !== null) lastEntry.current = entry;
    position.current = () =>
      rememberCalendar(identity, {
        entry: lastEntry.current,
        address,
        spot: scroll.spot(),
        seenMonth: sent.current.seen,
        top: live ? 0 : weekTop.current,
        expanded,
        pinned,
        adding: adding && draft.hasText() ? { date: adding.date, title: draft.read().title } : null,
        opened: opened.current,
      });
  });
  useLayoutEffect(() => () => position.current(), []);
  useLayoutEffect(() => {
    if (!recalled?.opened) return;
    const { taskId, segment } = recalled.opened;
    const detail = queryClient.getQueryData<TaskDetail>(taskQueryKey(taskId));
    const before = tasksRef.current.find((task) => task.id === taskId);
    if (detail && before && detail.version > before.version) {
      showOnCalendars(queryClient, detailAsTask(detail, before));
    }
    return claimNavigationFocus(() => cardIn(rootRef.current, taskId, segment));
  }, [recalled, queryClient]);

  const setScale = (next: CalendarScale) => {
    if (next === scale) return;
    leaveAdd();
    setAsked(null);
    keepCalendarScale(next);
    if (place.scale === "week") {
      const month = monthForWeek(place.week, today, seenMonth.current);
      return show({ scale: "month", month, week: firstWeekOf(month) }, search.day);
    }
    if (!live) {
      return show(
        { scale: "week", week: weekForMonth(place.month, search.day, today) },
        search.day,
      );
    }
    const month = scroll.finish();
    const { first, last } = scroll.visible();
    const seen = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const inMonth = seen.find((at) => monthsInWeek(at).some(([name]) => name === month));
    seenMonth.current = month;
    show({ scale: "week", week: seen.includes(thisWeek) ? thisWeek : (inMonth ?? first) });
  };
  const goToday = () => {
    leaveAdd();
    if (!live) return show(startOf(scale, today));
    const month = monthOf(today);
    scroll.go({ week: thisWeek - 1, offset: 0, month, show: thisWeek }, true);
  };

  const latest = useRef<CalendarActions>(null as never);
  const [actions] = useState<CalendarActions>(() => ({
    open: (...args) => latest.current.open(...args),
    grab: (...args) => latest.current.grab(...args),
    takeSwallowedClick: (clicks) => latest.current.takeSwallowedClick(clicks),
    isPressing: () => latest.current.isPressing(),
    ask: (...args) => latest.current.ask(...args),
    finish: (...args) => latest.current.finish(...args),
    step: (event) => latest.current.step(event),
    reach: (stop) => latest.current.reach(stop),
    add: (date) => latest.current.add(date),
    create: (...args) => latest.current.create(...args),
    closeAdd: (...args) => latest.current.closeAdd(...args),
    expand: (...args) => latest.current.expand(...args),
  }));
  useLayoutEffect(() => {
    latest.current = {
      open: (taskId, segment) => {
        opened.current = { taskId, segment };
        position.current();
      },
      grab: drag.begin,
      takeSwallowedClick: drag.takeSwallowedClick,
      isPressing: drag.isPressing,
      ask: (task, from) => askFor(task, from),
      finish: (task, action) => {
        changes.finish(task, action);
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body) return;
          currentStopIn(rootRef.current)?.focus({ preventScroll: true });
        });
      },
      step: (event) => stepBetweenStops(event, rootRef.current, lanes),
      reach: (stop) => setCursor(stop),
      add: (date) => {
        draft.askFocus();
        setAdding({ date, ...formRoom(scrollRef.current, weekly, slots) });
      },
      create: async (title, date) => {
        const task = await changes.create(title, date);
        if (!task) return false;
        setPinned(task.id);
        if (narrowed) announceCreated(task);
        return true;
      },
      closeAdd: (date, back) => {
        setAdding(null);
        draft.clear();
        if (!back) return;
        requestAnimationFrame(() =>
          rootRef.current
            ?.querySelector<HTMLElement>(`[data-add="${date}"]`)
            ?.focus({ preventScroll: true }),
        );
      },
      expand: (date, open) =>
        setExpanded((days) =>
          open ? [...days, date] : days.filter((day) => weekNo(day) !== weekNo(date)),
        ),
    };
  });

  const labels = useCalendarLabels(today, own);
  const kit: CalendarKit = {
    actions,
    draft,
    labels,
    today,
    own,
    weekly,
    viewerId,
    cardState: openedFromBoard(undefined),
  };

  const drawnMonth = Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i);
  const weeks = phone
    ? []
    : weekly
      ? [place.week]
      : size
        ? [...new Set([...drawnMonth, ...kept])]
            .filter((at) => at >= geometry.first && at <= geometry.last)
            .toSorted((a, b) => a - b)
        : [];
  const isWaiting = (at: number) => !loaded.error && !loaded.ready.includes(chunkOf(at));
  const heading = period ? labels.month(period) : labels.week(place.week);
  const settled = live ? rest.month === period : true;
  const periodWeeks = [...new Set(phoneDays.map(weekNo))];
  const waiting = periodWeeks.some(isWaiting);
  const none =
    settled &&
    !waiting &&
    !loaded.error &&
    !tasks.some((task) => overlaps(task, phoneDays[0]!, phoneDays.at(-1)!));
  const emptyText = narrowed ? t`No tasks match these filters` : t`No tasks`;

  const askedTask = asked ? tasks.find((task) => task.id === asked.taskId) : undefined;
  const openedBar = asked?.open ? asked.taskId : null;
  const closeAsked = (kind: Asked["kind"]) =>
    setAsked((now) => (now && now.kind === kind ? { ...now, open: false } : now));

  return (
    <div className="cal" data-scale={scale} ref={rootRef} data-task-calendar="">
      <CalendarToolbar
        scale={scale}
        heading={heading}
        announced={live ? labels.month(rest.month) : heading}
        status={<CalendarStatus loaded={loaded} emptyText={none && !phone ? emptyText : null} />}
        onTurn={turn}
        onToday={goToday}
        onScale={setScale}
      />
      <div
        className="cal-scroll"
        ref={scrollRef}
        onScroll={(e) => {
          if (!live && !drag.isPressing()) weekTop.current = e.currentTarget.scrollTop;
        }}
      >
        {phone ? (
          <PhoneMonth
            days={phoneDays}
            day={phoneDay}
            month={period}
            heading={heading}
            tasks={tasks}
            waiting={waiting}
            emptyText={emptyText}
            kit={kit}
            asked={openedBar}
            onDay={(date) => show(place, date)}
          />
        ) : (
          <CalendarGrid
            weeks={weeks}
            planner={planner}
            geometry={live ? geometry : null}
            rest={weekly ? { month: null, first: place.week, last: place.week } : rest}
            kit={kit}
            heading={heading}
            month={period}
            slots={slots}
            isWaiting={isWaiting}
            cursor={cursor}
            expanded={expanded}
            adding={adding}
            canAdd={changes.canCreate}
            asked={openedBar}
            lifted={lifted}
            busy={changes.busy}
            onFocusWeek={setFocusedWeek}
          />
        )}
      </div>
      {weekly && !phone ? (
        <>
          <span className="cal-edge" data-edge={-1} aria-hidden="true" />
          <span className="cal-edge" data-edge={1} aria-hidden="true" />
        </>
      ) : null}
      {asked && askedTask ? (
        <BarMenu
          asked={asked}
          task={askedTask}
          kit={kit}
          busy={changes.busy.includes(askedTask.id)}
          onClose={closeAsked}
          onDue={() => askFor(askedTask, cardIn(rootRef.current, askedTask.id), "due")}
          onPick={(due) => {
            closeAsked("due");
            const now = taskOf(askedTask.id) ?? askedTask;
            const changed = changes.changeDates(now, {
              start_date: now.start_date,
              due_date: due,
            });
            if (changed && due) keep(now.id);
          }}
        />
      ) : null}
      {lifted
        ? createPortal(
            <BarGhost lifted={lifted} kit={kit} scale={scale} ghostRef={ghostRef} />,
            document.body,
          )
        : null}
    </div>
  );
}
