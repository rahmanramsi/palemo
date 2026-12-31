import type { QueryClient } from "@tanstack/react-query";

import type { Me } from "@/api/generated/model/me";
import { meQueryKey } from "@/api/me-session";
import { reloadTaskLists } from "@/app/realtime/reload-task-lists";
import {
  addSignal,
  batchMatcher,
  countsReviews,
  createPinMemory,
  emptyBatch,
  isEmptyBatch,
  mayChangeKnowledgeLists,
  mayChangeTaskTotals,
  parseSignal,
  pinsAnyOf,
  searchesTasks,
  showsKnowledgeLists,
  showsOpenTaskCounts,
  showsPins,
  showsProjectCounts,
  showsReviewCounts,
  streamEvents,
  type Signal,
} from "@/app/realtime/signals";
import { createSlowLane } from "@/app/realtime/slow-lane";
import {
  flushDelay,
  pollDelay,
  reconnectDelay,
  resyncDelay,
  retryDelay,
  sessionCheckDelay,
} from "@/app/realtime/timing";
import { markScoresStale } from "@/shared/lib/score-cache";

const STREAM_URL = "/api/v1/stream";
const FAILURES_BEFORE_FALLBACK = 3;
const OWN_CHANGE_MS = 3_000;
const PROJECT_COUNTS_INTERVAL_MS = 60_000;
const REVIEW_COUNTS_INTERVAL_MS = 30_000;
const KNOWLEDGE_LISTS_INTERVAL_MS = 15_000;

let client: QueryClient | null = null;
let users = 0;
let source: EventSource | null = null;
let inFallback = false;
let failures = 0;
let interrupted = false;
let holds = 0;
let pending = emptyBatch();
const pinMemory = createPinMemory();
let flushedAt = Number.NEGATIVE_INFINITY;
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let flushDue = Number.POSITIVE_INFINITY;
let pollTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let sessionCheckTimer: ReturnType<typeof setTimeout> | undefined;
const projectCounts = createSlowLane(PROJECT_COUNTS_INTERVAL_MS, showsProjectCounts);
const reviewCounts = createSlowLane(REVIEW_COUNTS_INTERVAL_MS, showsReviewCounts);
const knowledgeLists = createSlowLane(
  KNOWLEDGE_LISTS_INTERVAL_MS,
  (queryKey) => showsKnowledgeLists(queryKey) || showsPins(queryKey),
);

const isVisible = () => document.visibilityState === "visible";

function postponeWhileHeld(from: QueryClient, tasks: ReadonlySet<string>): boolean {
  if (client !== from) return true;
  if (holds === 0) return false;
  for (const id of tasks) addSignal(pending, { kind: "task", id });
  return true;
}

function refreshReviewCounts(from: QueryClient) {
  if (!countsReviews(from.getQueryData<Me>(meQueryKey()))) return;
  void from.invalidateQueries({
    predicate: (query) => showsReviewCounts(query.queryKey),
    refetchType: "none",
  });
  reviewCounts.schedule(from);
}

function flush() {
  flushTimer = undefined;
  if (holds > 0 || !client || isEmptyBatch(pending)) return;
  flushedAt = performance.now();
  const batch = pending;
  pending = emptyBatch();
  if (batch.all) {
    void client.invalidateQueries();
    return;
  }
  if (mayChangeTaskTotals(batch)) {
    markScoresStale(client);
    void client.invalidateQueries({
      predicate: (query) =>
        showsOpenTaskCounts(query.queryKey) ||
        showsProjectCounts(query.queryKey) ||
        showsPins(query.queryKey),
      refetchType: "none",
    });
    projectCounts.schedule(client);
  }
  if (mayChangeKnowledgeLists(batch)) {
    void client.invalidateQueries({
      predicate: (query) =>
        showsKnowledgeLists(query.queryKey) ||
        (showsPins(query.queryKey) && pinsAnyOf(query.state.data, batch.knowledge)),
      refetchType: "none",
    });
    knowledgeLists.schedule(client);
  }
  const matches = batchMatcher(batch);
  for (const query of client.getQueryCache().findAll()) {
    if (showsPins(query.queryKey)) pinMemory.remember(query.state.data, batch.tasks, flushedAt);
  }
  const pinsChanged = pinMemory.recalls(batch.tasks, flushedAt);
  void client.invalidateQueries({
    predicate: (query) => matches(query.queryKey) || (pinsChanged && showsPins(query.queryKey)),
  });
  if (batch.live || batch.tasks.size === 0) return;
  refreshReviewCounts(client);
  const from = client;
  void reloadTaskLists(from, batch.tasks, () => postponeWhileHeld(from, batch.tasks));
}

function changedHere(): boolean {
  const since = Date.now() - OWN_CHANGE_MS;
  return (
    client
      ?.getMutationCache()
      .getAll()
      .some(({ state }) => state.status === "pending" || state.submittedAt > since) ?? false
  );
}

function searchesNow(): boolean {
  return (
    client
      ?.getQueryCache()
      .findAll({ type: "active" })
      .some((query) => searchesTasks(query.queryKey)) ?? false
  );
}

function flushIn(delay: number) {
  clearTimeout(flushTimer);
  flushDue = performance.now() + delay;
  flushTimer = setTimeout(flush, delay);
}

function scheduleFlush(prompt = changedHere()) {
  if (holds > 0 || isEmptyBatch(pending)) return;
  if (flushTimer !== undefined && !prompt) return;
  const delay = flushDelay({
    sinceLastFlush: performance.now() - flushedAt,
    searching: searchesNow(),
    share: prompt ? 0 : Math.random(),
  });
  if (flushTimer === undefined || performance.now() + delay < flushDue) flushIn(delay);
}

function scheduleResync() {
  if (holds > 0) return;
  flushIn(resyncDelay(isVisible(), Math.random()));
}

function receive(signal: Signal | null, prompt?: boolean) {
  if (!signal) return;
  const resyncing = pending.all;
  addSignal(pending, signal);
  if (!pending.all) scheduleFlush(prompt);
  else if (!resyncing) scheduleResync();
}

function pollNow() {
  if (isVisible()) receive({ kind: "poll" }, true);
}

function schedulePoll() {
  pollTimer = setTimeout(() => {
    schedulePoll();
    pollNow();
  }, pollDelay(Math.random()));
}

function onVisible() {
  if (!isVisible()) return;
  if (inFallback) pollNow();
  else scheduleFlush(true);
}

function startFallback() {
  if (inFallback) return;
  inFallback = true;
  schedulePoll();
  window.addEventListener("focus", pollNow);
}

function stopFallback() {
  inFallback = false;
  clearTimeout(pollTimer);
  pollTimer = undefined;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  window.removeEventListener("focus", pollNow);
}

function closeSource() {
  if (!source) return;
  source.onopen = null;
  source.onerror = null;
  source.close();
  source = null;
}

function giveUp() {
  closeSource();
  startFallback();
  openIn(retryDelay(Math.random()));
}

function openIn(delay: number) {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(open, delay);
}

function checkSession() {
  sessionCheckTimer ??= setTimeout(() => {
    sessionCheckTimer = undefined;
    void client?.refetchQueries({ queryKey: meQueryKey(), exact: true });
  }, sessionCheckDelay(Math.random()));
}

function reconnect() {
  closeSource();
  openIn(reconnectDelay(Math.random()));
}

function open() {
  retryTimer = undefined;
  if (users === 0) return;
  if (typeof EventSource === "undefined") {
    startFallback();
    return;
  }
  const stream = new EventSource(STREAM_URL, { withCredentials: true });
  source = stream;
  stream.onopen = () => {
    failures = 0;
    if (inFallback) stopFallback();
    if (interrupted) receive({ kind: "resync" });
    interrupted = false;
  };
  stream.onerror = () => {
    interrupted = true;
    const closed = stream.readyState === EventSource.CLOSED;
    if (closed) checkSession();
    failures = closed ? FAILURES_BEFORE_FALLBACK : failures + 1;
    if (inFallback || failures >= FAILURES_BEFORE_FALLBACK) giveUp();
    else reconnect();
  };
  for (const name of streamEvents) {
    stream.addEventListener(name, (event) => {
      receive(parseSignal(name, typeof event.data === "string" ? event.data : ""));
    });
  }
}

function stop() {
  closeSource();
  stopFallback();
  clearTimeout(flushTimer);
  clearTimeout(sessionCheckTimer);
  sessionCheckTimer = undefined;
  document.removeEventListener("visibilitychange", onVisible);
  projectCounts.clear();
  reviewCounts.clear();
  knowledgeLists.clear();
  flushTimer = undefined;
  flushDue = Number.POSITIVE_INFINITY;
  flushedAt = Number.NEGATIVE_INFINITY;
  pending = emptyBatch();
  pinMemory.clear();
  failures = 0;
  interrupted = false;
  client = null;
}

export function connectRealtime(queryClient: QueryClient): () => void {
  users += 1;
  client = queryClient;
  if (users === 1) {
    document.addEventListener("visibilitychange", onVisible);
    open();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users -= 1;
    if (users === 0) stop();
  };
}

export function holdRealtimeUpdates(): () => void {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    if (holds === 0) scheduleFlush();
  };
}
