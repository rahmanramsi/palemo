import { describe, expect, test } from "bun:test";

import {
  moveProject,
  openProjectIdOf,
  orderedProjects,
  parseProjectOrder,
  progressOf,
  PROJECT_ORDER_MAX,
  PROJECT_PANEL_LIMIT,
  projectPanelParams,
  serializeProjectOrder,
  withOpenProject,
} from "../src/app/shell/projects-section/model";
import { projectPanelKey } from "../src/app/shell/projects-section/storage";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const division = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const project = (n: number) => ({ id: id(n), name: `P${n}` });

describe("stored project order", () => {
  test("missing or invalid storage has no order", () => {
    for (const raw of [null, "{", "[]", "{}", '{"order":3}']) {
      expect(parseProjectOrder(raw)).toEqual([]);
    }
  });

  test("an order stored next to the removed settings is kept", () => {
    expect(
      parseProjectOrder(JSON.stringify({ sort: "manual", count: true, order: [id(2), id(1)] })),
    ).toEqual([id(2), id(1)]);
  });

  test("keeps valid ids, lower-cased, deduplicated and bounded", () => {
    const upper = id(1).toUpperCase();
    expect(parseProjectOrder(JSON.stringify({ order: [upper, id(1), "nope", 5, id(2)] }))).toEqual([
      id(1),
      id(2),
    ]);
    const many = Array.from({ length: PROJECT_ORDER_MAX + 20 }, (_, n) => id(n));
    expect(parseProjectOrder(serializeProjectOrder(many))).toHaveLength(PROJECT_ORDER_MAX);
  });

  test("storage key is per user and per division", () => {
    expect(projectPanelKey({ userId: "u1", divisionId: "d1" })).toBe("palemo-work-projects:u1:d1");
    expect(projectPanelKey({ userId: "u1", divisionId: "d2" })).not.toBe(
      projectPanelKey({ userId: "u1", divisionId: "d1" }),
    );
  });
});

describe("project list", () => {
  test("asks for active projects by name, compact and bounded", () => {
    expect(projectPanelParams(division)).toEqual({
      division_id: division,
      fields: "compact",
      status: ["active"],
      sort: "name",
      limit: PROJECT_PANEL_LIMIT,
    });
  });

  test("progress is the share of finished tasks, and 0 without tasks", () => {
    expect(progressOf({ tasks_done: 1, tasks_total: 4 })).toBe(25);
    expect(progressOf({ tasks_done: 0, tasks_total: 0 })).toBe(0);
  });

  test("dragged projects first, the others after them by name", () => {
    const byName = [project(1), project(2), project(3)];
    expect(orderedProjects(byName, []).map((p) => p.name)).toEqual(["P1", "P2", "P3"]);
    expect(orderedProjects(byName, [id(3), id(99)]).map((p) => p.name)).toEqual(["P3", "P1", "P2"]);
  });

  test("moving rewrites the visible order and keeps hidden stored ids after it", () => {
    const visible = [id(1), id(2), id(3)];
    expect(moveProject(visible, [id(9)], id(3), 0)).toEqual([id(3), id(1), id(2), id(9)]);
    expect(moveProject(visible, [], id(1), 2)).toEqual([id(2), id(3), id(1)]);
    expect(moveProject(visible, [], id(1), 99)).toEqual([id(2), id(3), id(1)]);
    expect(moveProject(visible, [id(2)], id(1), 1)).toEqual([id(2), id(1), id(3)]);
  });
});

describe("open project", () => {
  test("detail and edit paths name the open project", () => {
    expect(openProjectIdOf(`/projects/${id(4)}`)).toBe(id(4));
    expect(openProjectIdOf(`/projects/${id(4)}/edit`)).toBe(id(4));
    expect(openProjectIdOf("/projects/new")).toBe(null);
    expect(openProjectIdOf("/projects")).toBe(null);
  });

  test("an open project filtered out stays visible at the end", () => {
    const listed = [project(1)];
    const open = project(5);
    expect(withOpenProject(listed, open).map((p) => p.name)).toEqual(["P1", "P5"]);
    expect(withOpenProject(listed, listed[0]).map((p) => p.name)).toEqual(["P1"]);
    expect(withOpenProject(listed, null)).toEqual(listed);
  });
});
