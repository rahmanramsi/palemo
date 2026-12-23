import { describe, expect, test } from "bun:test";

import type { MessageDescriptor } from "@lingui/core";

import { actionLabel } from "../src/features/audit/labels";

const i18n = { _: (d: MessageDescriptor) => d.message ?? "" };

describe("actionLabel", () => {
  test("names task moves and withdrawn reviews", () => {
    expect(actionLabel(i18n, "task.move")).toBe("Task moved");
    expect(actionLabel(i18n, "task.reorder")).toBe("Task reordered");
    expect(actionLabel(i18n, "review.withdraw")).toBe("Review withdrawn");
  });

  test("names every label, column, parent, and review change", () => {
    const labels = {
      "label.create": "Label created",
      "label.update": "Label changed",
      "label.delete": "Label deleted",
      "project.board_columns": "Board columns changed",
      "review.reroute": "Reviewers changed",
      "review.update_notes": "Review note changed",
      "task.column": "Task board column changed",
      "task.labels": "Task labels changed",
      "task.parent": "Parent task changed",
    };
    for (const [action, label] of Object.entries(labels)) {
      expect(actionLabel(i18n, action)).toBe(label);
    }
  });

  test("falls back to the raw code", () => {
    expect(actionLabel(i18n, "unknown.action")).toBe("unknown.action");
  });
});
