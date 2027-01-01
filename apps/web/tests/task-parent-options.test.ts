import { describe, expect, test } from "bun:test";

import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import type { TaskParent } from "@/shared/tasks/task-parent";
import {
  isSameParent,
  linkableKpis,
  optionMatches,
  withCurrentFirst,
  withoutListed,
  type LinkedTaskParent,
} from "@/shared/tasks/task-parent-options";

const kpi = (id: string, name: string, objective: string, year: number) =>
  ({
    kpi: { id, name },
    objective: { id: `o-${id}`, name: objective, year, division_id: "d" },
  }) as KpiWithObjective;

const project = (id: string): LinkedTaskParent => ({
  kind: "project",
  id,
  name: id,
  divisionId: "d",
});

describe("linkableKpis", () => {
  const rows = [
    kpi("a", "Revenue", "Grow", 2027),
    kpi("b", "Churn", "Keep", 2026),
    kpi("c", "Old", "Grow", 2025),
  ];
  const ids = (fromYear: number) => linkableKpis(rows, fromYear).map((o) => o.parent.id);

  test("leaves out closed years", () => {
    expect(ids(2026)).toEqual(["a", "b"]);
    expect(ids(0)).toEqual(["a", "b", "c"]);
  });

  test("while a search runs only options that fit the text stay listed", () => {
    const fitting = (typed: string) =>
      linkableKpis(rows, 0)
        .filter((option) => optionMatches(option, typed))
        .map((o) => o.parent.id);
    expect(fitting("GROW")).toEqual(["a", "c"]);
    expect(fitting("churn")).toEqual(["b"]);
    expect(fitting("zzz")).toEqual([]);
  });
});

describe("withCurrentFirst", () => {
  const found = [{ parent: project("a") }, { parent: project("b"), detail: "B" }];
  const ids = (current: TaskParent, searching: boolean) =>
    withCurrentFirst(current, "project", found, searching).map((o) => o.parent.id);

  test("the current one leads and is listed once", () => {
    expect(ids(project("b"), false)).toEqual(["b", "a"]);
    expect(ids(project("z"), false)).toEqual(["z", "a", "b"]);
  });

  test("not while searching and not in the other kind", () => {
    expect(ids(project("z"), true)).toEqual(["a", "b"]);
    expect(ids({ ...project("z"), kind: "kpi" }, false)).toEqual(["a", "b"]);
    expect(ids({ kind: "standalone" }, false)).toEqual(["a", "b"]);
  });
});

describe("isSameParent", () => {
  test("compares kind and id", () => {
    expect(isSameParent(project("a"), project("a"))).toBe(true);
    expect(isSameParent(project("a"), { ...project("a"), kind: "kpi" })).toBe(false);
    expect(isSameParent({ kind: "standalone" }, { kind: "standalone", divisionId: "d" })).toBe(
      true,
    );
    expect(isSameParent({ kind: "standalone" }, project("a"))).toBe(false);
  });
});

describe("withoutListed", () => {
  const all = linkableKpis([kpi("a", "A", "O", 2027), kpi("b", "B", "O", 2027)], 0);

  test("a KPI already listed as the user's own is not repeated", () => {
    const own = linkableKpis([kpi("b", "B", "O", 2027)], 0);
    expect(withoutListed(all, own).map((o) => o.parent.id)).toEqual(["a"]);
    expect(withoutListed(all, [])).toEqual(all);
  });

  test("a project with the same id is not the same option", () => {
    expect(withoutListed(all, [{ parent: project("a") }])).toEqual(all);
  });
});
