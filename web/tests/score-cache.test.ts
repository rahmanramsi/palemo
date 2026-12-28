import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

import { invalidateAfterCheckins } from "../src/features/objectives/checkins";
import { invalidateObjectiveTree, removeObjective } from "../src/features/objectives/queries";
import {
  markScoresStale,
  refreshScoresInBackground,
  showsScores,
} from "../src/shared/lib/score-cache";
import { invalidateAfterTaskChange } from "../src/shared/lib/task-cache";

const person = ["/api/v1/people/u1/score", { year: 2026 }];
const people = ["/api/v1/dashboard/divisions/d1/people", { year: 2026 }];
const division = ["/api/v1/dashboard/divisions/d1", { year: 2026 }];
const overview = ["/api/v1/dashboard/overview", { year: 2026 }];
const scoreKeys = [person, people, division, overview];
const otherKeys = [["/api/v1/people", { q: "a" }], ["/api/v1/me"], ["/api/v1/knowledge"]];

const kpi = (id: string) => ({ id, objective_id: `objective-${id}`, division_id: "d1" });

let client: QueryClient;
let stops: (() => void)[] = [];
let fetches: Record<string, number> = {};

function show(queryKey: readonly unknown[]) {
  const path = String(queryKey[0]);
  const observer = new QueryObserver(client, {
    queryKey,
    staleTime: Infinity,
    queryFn: () => {
      fetches[path] = (fetches[path] ?? 0) + 1;
      return { path };
    },
  });
  stops.push(observer.subscribe(() => undefined));
}

const isStale = (queryKey: readonly unknown[]) => client.getQueryState(queryKey)?.isInvalidated;
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  for (const key of [...scoreKeys, ...otherKeys]) client.setQueryData(key, { cached: true });
  stops = [];
  fetches = {};
});
afterEach(() => {
  for (const stop of stops) stop();
  client.clear();
});

describe("which queries show scores", () => {
  test("personal scores and every dashboard, not the people search", () => {
    for (const key of scoreKeys) expect(showsScores(key)).toBe(true);
    for (const key of otherKeys) expect(showsScores(key)).toBe(false);
    expect(showsScores([{ scope: "score" }])).toBe(false);
  });
});

describe("changes that can move a score", () => {
  const changes: [string, () => unknown][] = [
    ["an actual is saved", () => invalidateAfterCheckins(client, [kpi("k1")])],
    ["a KPI is edited or archived", () => invalidateObjectiveTree(client, "o1")],
    ["an objective is deleted", () => removeObjective(client, "o1")],
    ["a task is finished", () => invalidateAfterTaskChange(client, undefined)],
  ];
  for (const [name, change] of changes) {
    test(`${name}: all scores are stale, other data is not`, async () => {
      await change();
      for (const key of scoreKeys) expect(isStale(key)).toBe(true);
      for (const key of otherKeys) expect(isStale(key)).toBe(false);
    });
  }
});

describe("cost of a refresh", () => {
  test("only the score on screen is requested again", async () => {
    show(person);
    refreshScoresInBackground(client);
    await settled();
    expect(fetches).toEqual({ "/api/v1/people/u1/score": 1 });
    expect(isStale(people)).toBe(true);
  });

  test("a sheet with several KPIs asks for the score once", async () => {
    show(person);
    await invalidateAfterCheckins(client, [kpi("k1"), kpi("k2"), kpi("k3"), kpi("k1")]);
    await settled();
    expect(fetches).toEqual({ "/api/v1/people/u1/score": 1 });
  });

  test("changes by other people request nothing until the score is opened", async () => {
    show(person);
    markScoresStale(client);
    await settled();
    expect(fetches).toEqual({});
    expect(isStale(person)).toBe(true);
  });
});
