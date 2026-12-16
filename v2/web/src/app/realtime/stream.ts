import type { QueryClient } from "@tanstack/react-query";

import { meQueryKey } from "@/api/me-session";
import {
  addSignal,
  batchMatcher,
  emptyBatch,
  isEmptyBatch,
  parseSignal,
  streamEvents,
  type Signal,
} from "@/app/realtime/signals";

export type RealtimeStatus = "off" | "connecting" | "live" | "fallback";

const STREAM_URL = "/api/v1/stream";
const FLUSH_MS = 250;
const FAILURES_BEFORE_FALLBACK = 3;
const FALLBACK_POLL_MS = 60_000;
const FALLBACK_RETRY_MS = 120_000;

let client: QueryClient | null = null;
let users = 0;
let source: EventSource | null = null;
let status: RealtimeStatus = "off";
let failures = 0;
let holds = 0;
let pending = emptyBatch();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let pollTimer: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setStatus(next: RealtimeStatus) {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
}

export function getRealtimeStatus(): RealtimeStatus {
  return status;
}

export function subscribeRealtimeStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function flush() {
  flushTimer = undefined;
  if (holds > 0 || !client || isEmptyBatch(pending)) return;
  const batch = pending;
  pending = emptyBatch();
  if (batch.all) {
    void client.invalidateQueries();
    return;
  }
  const matches = batchMatcher(batch);
  void client.invalidateQueries({ predicate: (query) => matches(query.queryKey) });
}

function scheduleFlush() {
  if (holds > 0 || flushTimer !== undefined) return;
  flushTimer = setTimeout(flush, FLUSH_MS);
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
  if (status === "fallback") return;
  setStatus("fallback");
  pollTimer = setInterval(poll, FALLBACK_POLL_MS);
  window.addEventListener("focus", poll);
  document.addEventListener("visibilitychange", onVisible);
}

function stopFallback() {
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
  const recovering = status === "fallback";
  if (!recovering) setStatus("connecting");
  const stream = new EventSource(STREAM_URL, { withCredentials: true });
  source = stream;
  stream.onopen = () => {
    failures = 0;
    if (status === "fallback") {
      stopFallback();
      receive({ kind: "resync" });
    }
    setStatus("live");
  };
  stream.onerror = () => {
    const closed = stream.readyState === EventSource.CLOSED;
    if (closed) void client?.refetchQueries({ queryKey: meQueryKey(), exact: true });
    failures = closed ? FAILURES_BEFORE_FALLBACK : failures + 1;
    if (status === "fallback" || failures >= FAILURES_BEFORE_FALLBACK) giveUp();
    else setStatus("connecting");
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
  flushTimer = undefined;
  pending = emptyBatch();
  failures = 0;
  client = null;
  setStatus("off");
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
