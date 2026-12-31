import { expect, test } from "bun:test";

import { trailOf } from "../src/app/shell/page-top-bar";
import { sidebarOpenFrom } from "../src/app/shell/sidebar-open";

test("the panel is open unless it was folded", () => {
  expect(sidebarOpenFrom(null)).toBe(true);
  expect(sidebarOpenFrom("open")).toBe(true);
  expect(sidebarOpenFrom("unknown")).toBe(true);
  expect(sidebarOpenFrom("closed")).toBe(false);
});

test("the breadcrumb never repeats the title or a step", () => {
  const step = (label: string) => ({ label, link: null });
  expect(trailOf([step("Projects"), step("Projects"), step("Website")], "Website")).toEqual([
    step("Projects"),
  ]);
  const waiting = { ...step("My division"), pending: true };
  expect(trailOf([waiting, waiting], "My division")).toEqual([waiting, waiting]);
});
