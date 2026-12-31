import type { QueryClient } from "@tanstack/react-query";

import { meQueryKey } from "@/api/me-session";
import {
  addSignal,
  batchMatcher,
  createPinMemory,
  emptyBatch,
  flushDelay,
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
  streamEvents,
  type Signal,
} from "@/app/realtime/signals";
import { refetchForTasks } from "@/shared/lib/changed-tasks";
import { markScoresStale } from "@/shared/lib/score-cache";

const STREAM_URL = "/api/v1/stream";
const FAILURES_BEFORE_FALLBACK = 3;
const FALLBACK_POLL_MS = 60_000;
const FALLBACK_RETRY_MS = 120_000;
const PROJECT_COUNTS_INTERVAL_MS = 30_000;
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
let pollTimer: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let projectCountsTimer: ReturnType<typeof setTimeout> | undefined;
let projectCountsAt = Number.NEGATIVE_INFINITY;
let knowledgeListsTimer: ReturnType<typeof setTimeout> | undefined;
let knowledgeListsAt = Number.NEGATIVE_INFINITY;

function refreshProjectCounts() {
  projectCountsTimer = undefined;
  projectCountsAt = performance.now();
  void client?.refetchQueries({
    predicate: (query) => showsProjectCounts(query.queryKey) && query.isStale(),
    type: "active",
  });
}

function scheduleProjectCounts() {
  if (projectCountsTimer !== undefined) return;
  const wait = projectCountsAt + PROJECT_COUNTS_INTERVAL_MS - performance.now();
  projectCountsTimer = setTimeout(refreshProjectCounts, Math.max(0, wait));
}

function refreshKnowledgeLists() {
  knowledgeListsTimer = undefined;
  knowledgeListsAt = performance.now();
  void client?.refetchQueries({
    predicate: (query) =>
      (showsKnowledgeLists(query.queryKey) || showsPins(query.queryKey)) && query.isStale(),
    type: "active",
  });
}

function scheduleKnowledgeLists() {
  if (knowledgeListsTimer !== undefined) return;
  const wait = knowledgeListsAt + KNOWLEDGE_LISTS_INTERVAL_MS - performance.now();
  knowledgeListsTimer = setTimeout(refreshKnowledgeLists, Math.max(0, wait));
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
    scheduleProjectCounts();
  }
  if (mayChangeKnowledgeLists(batch)) {
    void client.invalidateQueries({
      predicate: (query) =>
        showsKnowledgeLists(query.queryKey) ||
        (showsPins(query.queryKey) && pinsAnyOf(query.state.data, batch.knowledge)),
      refetchType: "none",
    });
    scheduleKnowledgeLists();
  }
  const matches = batchMatcher(batch);
  for (const query of client.getQueryCache().findAll()) {
    if (showsPins(query.queryKey)) pinMemory.remember(query.state.data, batch.tasks, flushedAt);
  }
  const pinsChanged = pinMemory.recalls(batch.tasks, flushedAt);
  const refetch = () =>
    void client?.invalidateQueries({
      predicate: (query) => matches(query.queryKey) || (pinsChanged && showsPins(query.queryKey)),
    });
  if (batch.live) refetch();
  else refetchForTasks(batch.tasks, refetch);
}

function scheduleFlush() {
  if (holds > 0 || flushTimer !== undefined) return;
  const searching =
    client !== null &&
    client
      .getQueryCache()
      .findAll({ type: "active" })
      .some((query) => searchesTasks(query.queryKey));
  flushTimer = setTimeout(flush, flushDelay(performance.now() - flushedAt, searching));
}

function receive(signal: Signal | null) {
  if (!signal) return;
  addSignal(pending, signal);
  scheduleFlush();
}

function poll() {
  if (document.visibilityState === "visible") receive({ kind: "poll" });
}

function onVisible() {
  if (document.visibilityState === "visible") receive({ kind: "poll" });
}

function startFallback() {
  if (inFallback) return;
  inFallback = true;
  pollTimer = setInterval(poll, FALLBACK_POLL_MS);
  window.addEventListener("focus", poll);
  document.addEventListener("visibilitychange", onVisible);
}

function stopFallback() {
  inFallback = false;
  clearInterval(pollTimer);
  pollTimer = undefined;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  window.removeEventListener("focus", poll);
  document.removeEventListener("visibilitychange", onVisible);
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
  clearTimeout(retryTimer);
  retryTimer = setTimeout(open, FALLBACK_RETRY_MS);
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
    if (closed) void client?.refetchQueries({ queryKey: meQueryKey(), exact: true });
    failures = closed ? FAILURES_BEFORE_FALLBACK : failures + 1;
    if (inFallback || failures >= FAILURES_BEFORE_FALLBACK) giveUp();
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
  clearTimeout(projectCountsTimer);
  projectCountsTimer = undefined;
  projectCountsAt = Number.NEGATIVE_INFINITY;
  clearTimeout(knowledgeListsTimer);
  knowledgeListsTimer = undefined;
  knowledgeListsAt = Number.NEGATIVE_INFINITY;
  flushTimer = undefined;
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
  if (users === 1) open();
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
