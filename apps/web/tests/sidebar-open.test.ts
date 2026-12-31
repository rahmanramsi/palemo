import { expect, test } from "bun:test";

import { trailOf } from "../src/app/shell/page-top-bar";
import { sidebarOpenFrom } from "../src/app/shell/sidebar-open";

test("the sidebar starts open on desktop and closed on tablet", () => {
  expect(sidebarOpenFrom(null, true)).toBe(true);
  expect(sidebarOpenFrom(null, false)).toBe(false);
});

test("a stored choice wins at every width", () => {
  expect(sidebarOpenFrom("closed", true)).toBe(false);
  expect(sidebarOpenFrom("open", false)).toBe(true);
  expect(sidebarOpenFrom("unknown", true)).toBe(true);
});

test("the breadcrumb never repeats the title or a step", () => {
  const step = (label: string) => ({ label, link: null });
  expect(trailOf([step("Projects"), step("Projects"), step("Website")], "Website")).toEqual([
    step("Projects"),
  ]);
  const waiting = { ...step("My division"), pending: true };
  expect(trailOf([waiting, waiting], "My division")).toEqual([waiting, waiting]);
});
