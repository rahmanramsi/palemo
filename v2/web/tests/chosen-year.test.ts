import { afterEach, expect, test } from "bun:test";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";

import { carryChosenYear, forgetChosenYear, noteShownYear } from "@/shared/lib/chosen-year";
import { todayInZone } from "@/shared/lib/org-date";
import { searchObject, yearParam } from "@/shared/lib/search";

const thisYear = Number(todayInZone().slice(0, 4));
const lastYear = thisYear - 1;
const nextYear = thisYear + 1;
const divisionId = "01a2b006-10ce-770d-b28f-f5bf0b78065e";

function openApp(at: string) {
  const root = createRootRoute();
  const yearRoute = (path: string) =>
    createRoute({
      getParentRoute: () => root,
      path,
      validateSearch: searchObject({ year: yearParam }),
      search: { middlewares: [carryChosenYear<{ year?: number | undefined }>()] },
    });
  const plainRoute = (path: string) => createRoute({ getParentRoute: () => root, path });
  const router = createRouter({
    routeTree: root.addChildren([
      ...[
        "/overview",
        "/division",
        "/division/kpis",
        "/my-kpis",
        "/org/divisions/$divisionId",
        "/scores/$userId",
      ].map(yearRoute),
      ...["/tasks", "/objectives/$objectiveId", "/login"].map(plainRoute),
    ]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  const arrive = () => {
    router.updateLatestLocation();
    noteShownYear(router.latestLocation);
    return router.latestLocation.href;
  };
  const go = (to: string, search?: { year?: number }) => {
    router.history.push(
      router.buildLocation({ to, ...(search ? { search } : {}) } as never).publicHref,
    );
    return arrive();
  };
  const back = () => {
    router.history.back();
    return arrive();
  };
  arrive();
  const linkTo = (to: string, params?: Record<string, string>) =>
    router.buildLocation({ to, ...(params ? { params } : {}) } as never).href;
  return { go, back, linkTo };
}

afterEach(forgetChosenYear);

test("starts at the current year, without a year in the address", () => {
  const { go } = openApp("/overview");
  expect(go("/division")).toBe("/division");
  expect(go("/my-kpis")).toBe("/my-kpis");
});

test("a year chosen on one page opens on the other year pages", () => {
  const { go, linkTo } = openApp("/overview");
  go("/overview", { year: lastYear });
  expect(go("/division")).toBe(`/division?year=${lastYear}`);
  expect(go("/division/kpis")).toBe(`/division/kpis?year=${lastYear}`);
  expect(go("/my-kpis")).toBe(`/my-kpis?year=${lastYear}`);
  expect(linkTo("/org/divisions/$divisionId", { divisionId })).toBe(
    `/org/divisions/${divisionId}?year=${lastYear}`,
  );
  expect(linkTo("/scores/$userId", { userId: divisionId })).toBe(
    `/scores/${divisionId}?year=${lastYear}`,
  );
});

test("the year survives pages without a year and never reaches their address", () => {
  const { go } = openApp("/my-kpis");
  go("/my-kpis", { year: nextYear });
  expect(go("/tasks")).toBe("/tasks");
  expect(go(`/objectives/${divisionId}`)).toBe(`/objectives/${divisionId}`);
  expect(go("/overview")).toBe(`/overview?year=${nextYear}`);
});

test("choosing the current year again returns every page to it", () => {
  const { go } = openApp("/overview");
  go("/overview", { year: lastYear });
  expect(go("/overview", { year: thisYear })).toBe("/overview");
  expect(go("/division")).toBe("/division");
});

test("a year in the link wins over the chosen year", () => {
  const { go } = openApp("/overview");
  go("/overview", { year: lastYear });
  expect(go("/division", { year: nextYear })).toBe(`/division?year=${nextYear}`);
  go("/overview", { year: lastYear });
  expect(go("/division", { year: thisYear })).toBe("/division");
});

test("Back shows and carries the year of that page", () => {
  const { go, back } = openApp("/overview");
  go("/overview", { year: lastYear });
  expect(back()).toBe("/overview");
  expect(go("/division")).toBe("/division");
});

test("signing out or switching account forgets the year", () => {
  const { go } = openApp("/overview");
  go("/overview", { year: lastYear });
  go("/login");
  forgetChosenYear();
  expect(go("/overview")).toBe("/overview");
});

test("an unusable year in the address counts as the current year", () => {
  const { go } = openApp("/overview?year=abc");
  expect(go("/division")).toBe("/division");
});
