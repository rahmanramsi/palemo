import { describe, expect, test } from "bun:test";

import type { Label } from "../src/api/generated/model/label";
import type { LabelColor } from "../src/api/generated/model/labelColor";
import {
  labelColors,
  labelFilterGroups,
  labelsFromIds,
  labelTone,
  labelToneClass,
  normalizeLabelName,
  sameLabelIds,
  splitLabels,
  toggleLabelId,
} from "../src/features/tasks/labels/label-model";
import { statusToneClass } from "../src/shared/display/status-badge";

const label = (id: string, name: string, color: LabelColor = "gray", division = "d1"): Label => ({
  id,
  division_id: division,
  name,
  color,
  version: 1,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
});

describe("labelToneClass", () => {
  test("maps every color to a status tone", () => {
    expect(labelColors.map((c) => labelTone(c))).toEqual([
      "neutral",
      "info",
      "on_track",
      "at_risk",
      "late",
      "danger",
    ]);
  });

  test("reuses the status badge classes", () => {
    expect(labelToneClass("gray")).toBe(statusToneClass("neutral"));
    expect(labelToneClass("blue")).toBe(statusToneClass("info"));
    expect(labelToneClass("green")).toBe(statusToneClass("on_track"));
    expect(labelToneClass("yellow")).toBe(statusToneClass("at_risk"));
    expect(labelToneClass("orange")).toBe(statusToneClass("late"));
    expect(labelToneClass("red")).toBe(statusToneClass("danger"));
  });

  test("unknown colors fall back to neutral", () => {
    expect(labelToneClass("purple" as LabelColor)).toBe(statusToneClass("neutral"));
  });
});

describe("splitLabels", () => {
  test("keeps everything without a max or under it", () => {
    expect(splitLabels([1, 2, 3], undefined)).toEqual({ shown: [1, 2, 3], hidden: [] });
    expect(splitLabels([1, 2, 3], 3)).toEqual({ shown: [1, 2, 3], hidden: [] });
  });

  test("collapses the rest past max", () => {
    expect(splitLabels([1, 2, 3, 4], 2)).toEqual({ shown: [1, 2], hidden: [3, 4] });
    expect(splitLabels([1, 2], 0)).toEqual({ shown: [], hidden: [1, 2] });
  });
});

describe("toggleLabelId", () => {
  test("adds and removes", () => {
    expect(toggleLabelId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleLabelId(["a", "b"], "a")).toEqual(["b"]);
  });

  test("never goes past the max", () => {
    expect(toggleLabelId(["a", "b"], "c", 2)).toEqual(["a", "b"]);
    expect(toggleLabelId(["a", "b"], "a", 2)).toEqual(["b"]);
  });
});

describe("label helpers", () => {
  test("sameLabelIds ignores order", () => {
    expect(sameLabelIds(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameLabelIds(["a"], ["a", "b"])).toBe(false);
    expect(sameLabelIds(["a", "c"], ["a", "b"])).toBe(false);
  });

  test("normalizeLabelName trims and collapses spaces", () => {
    expect(normalizeLabelName("  Needs   design ")).toBe("Needs design");
  });

  test("labelsFromIds keeps order and skips unknown ids", () => {
    const all = [label("a", "Alpha", "red"), label("b", "Beta", "blue")];
    expect(labelsFromIds(["b", "x", "a"], all)).toEqual([
      { id: "b", name: "Beta", color: "blue" },
      { id: "a", name: "Alpha", color: "red" },
    ]);
  });
});

describe("labelFilterGroups", () => {
  test("one division is not grouped and is sorted by name", () => {
    const result = labelFilterGroups([
      { divisionId: "d1", divisionName: "Ops", labels: [label("b", "beta"), label("a", "Alpha")] },
    ]);
    expect(result.grouped).toBe(false);
    expect(result.groups[0]?.options.map((o) => o.label)).toEqual(["Alpha", "beta"]);
  });

  test("several divisions with labels are grouped, empty ones dropped", () => {
    const result = labelFilterGroups([
      { divisionId: "d1", divisionName: "Ops", labels: [label("a", "Alpha")] },
      { divisionId: "d2", divisionName: "Sales", labels: [] },
      { divisionId: "d3", divisionName: "IT", labels: [label("c", "Bug", "red", "d3")] },
    ]);
    expect(result.grouped).toBe(true);
    expect(result.groups.map((g) => g.name)).toEqual(["Ops", "IT"]);
    expect(result.groups[1]?.options).toEqual([{ value: "c", label: "Bug", color: "red" }]);
  });

  test("duplicate divisions appear once", () => {
    const source = { divisionId: "d1", divisionName: "Ops", labels: [label("a", "Alpha")] };
    const result = labelFilterGroups([source, source]);
    expect(result.grouped).toBe(false);
    expect(result.groups).toHaveLength(1);
  });

  test("no labels gives no groups", () => {
    expect(labelFilterGroups([])).toEqual({ grouped: false, groups: [] });
  });
});
