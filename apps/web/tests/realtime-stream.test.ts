import { MutationObserver, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Me } from "../src/api/generated/model/me";
import { meQueryKey } from "../src/api/me-session";
import { connectRealtime, holdRealtimeUpdates } from "../src/app/realtime/stream";

const id = "0193b5e2-7c1a-7d2e-9f00-1a2b3c4d5e6f";
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  random: Math.random,
};

type Timer = { delay: number; run: () => void };
type Handler = (event: { data: string }) => void;

class FakeSource {
  static CLOSED = 2;
  static opened: FakeSource[] = [];
  readyState = 1;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  handlers = new Map<string, Handler>();
  constructor() {
    FakeSource.opened.push(this);
  }
  addEventListener(name: string, handler: Handler) {
    this.handlers.set(name, handler);
  }
  close() {
    this.readyState = 2;
  }
  send(name: string, data: object = {}) {
    this.handlers.get(name)?.({ data: JSON.stringify(data) });
  }
  drop(closed: boolean) {
    this.readyState = closed ? 2 : 0;
    this.onerror?.();
  }
}

const timers = new Map<number, Timer>();
let page: EventTarget & { visibilityState: string };
let share = 0;
let client: QueryClient;
let disconnect: () => void;
let meReads = 0;
let stopMe: () => void;

const delays = () => [...timers.values()].map(({ delay }) => Math.round(delay));
const source = () => FakeSource.opened.at(-1) as FakeSource;

function runNext() {
  const [key, timer] = [...timers].toSorted(([, a], [, b]) => a.delay - b.delay)[0] ?? [];
  if (key === undefined || !timer) throw new Error("no timer is waiting");
  timers.delete(key);
  timer.run();
}

function watchMe(role: "staff" | "supervisor") {
  const me = { tenant_role: null, pending_reviews_count: 0, memberships: [{ role }] };
  client.setQueryData(meQueryKey(), me as unknown as Me);
  const observer = new QueryObserver(client, {
    queryKey: meQueryKey(),
    queryFn: () => {
      meReads += 1;
      return me as unknown as Me;
    },
    staleTime: 300_000,
  });
  stopMe = observer.subscribe(() => undefined);
}

beforeEach(() => {
  timers.clear();
  FakeSource.opened = [];
  meReads = 0;
  share = 0.5;
  stopMe = () => undefined;
  client = new QueryClient();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  let next = 1;
  const fake = {
    document: page,
    window: new EventTarget(),
    EventSource: FakeSource,
    setTimeout: (run: () => void, delay = 0) => {
      timers.set(next, { run, delay });
      return next++;
    },
    clearTimeout: (key: number) => void timers.delete(key),
  };
  Object.assign(globalThis, fake);
  Math.random = () => share;
  disconnect = connectRealtime(client);
  source().onopen?.();
});

afterEach(() => {
  disconnect();
  stopMe();
  Object.assign(globalThis, {
    setTimeout: real.setTimeout,
    clearTimeout: real.clearTimeout,
  });
  for (const name of ["document", "window", "EventSource"])
    Reflect.deleteProperty(globalThis, name);
  Math.random = real.random;
  client.clear();
});

describe("connectRealtime", () => {
  test("someone else's change waits for this tab's own random moment", () => {
    share = 0.9;
    source().send("task.changed", { id });
    share = 0.1;
    source().send("task.changed", { id: id.replace("0193", "0194") });
    expect(delays()).toEqual([2_950]);
  });

  test("the user's own change is not delayed, even behind a waiting signal", () => {
    source().send("task.changed", { id });
    expect(delays()).toEqual([1_750]);
    void new MutationObserver(client, { mutationFn: () => new Promise(() => undefined) }).mutate();
    source().send("task.changed", { id });
    expect(delays()).toEqual([250]);
  });

  test("a task signal does not read /me for staff", () => {
    watchMe("staff");
    source().send("task.changed", { id });
    runNext();
    while (timers.size > 0) runNext();
    expect(meReads).toBe(0);
  });

  test("people who decide reviews read /me at most every thirty seconds", () => {
    watchMe("supervisor");
    source().send("task.changed", { id });
    runNext();
    while (timers.size > 0) runNext();
    expect(meReads).toBe(1);
    source().send("task.changed", { id });
    runNext();
    expect(Math.min(...delays())).toBeGreaterThan(29_000);
  });

  test("a lost connection is opened again at a random moment and reloads everything later", () => {
    source().drop(false);
    expect(delays()).toEqual([4_000]);
    runNext();
    expect(FakeSource.opened.length).toBe(2);
    source().onopen?.();
    expect(delays()).toEqual([4_250]);
    source().send("task.changed", { id });
    expect(delays()).toEqual([4_250]);
  });

  test("a hidden tab reloads later, and at once when it is looked at", () => {
    page.visibilityState = "hidden";
    source().send("resync");
    expect(delays()).toEqual([15_250]);
    page.visibilityState = "visible";
    page.dispatchEvent(new Event("visibilitychange"));
    expect(delays()).toEqual([250]);
  });

  test("a refused stream polls, retries and checks the session at random moments", () => {
    share = 0;
    source().drop(true);
    expect(delays().toSorted((a, b) => a - b)).toEqual([0, 45_000, 90_000]);
    disconnect();
    expect(delays()).toEqual([]);
    disconnect = connectRealtime(client);
    share = 0.99;
    source().drop(true);
    expect(delays().toSorted((a, b) => a - b)).toEqual([2_970, 74_700, 149_400]);
  });

  test("updates held during a drag are applied when it ends", () => {
    const release = holdRealtimeUpdates();
    source().send("task.changed", { id });
    expect(delays()).toEqual([]);
    release();
    expect(delays()).toEqual([1_750]);
  });
});
