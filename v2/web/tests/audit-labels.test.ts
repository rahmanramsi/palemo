import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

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

  test("names attachments and access changes from Ecopa", () => {
    expect(actionLabel(i18n, "task_attachment.create")).toBe("Attachment added");
    expect(actionLabel(i18n, "task_attachment.delete")).toBe("Attachment deleted");
    expect(actionLabel(i18n, "user.ecopa_access_revoked")).toBe("Access removed through Ecopa");
  });

  test("has an Indonesian translation for every label", () => {
    const source = readFileSync(
      new URL("../src/features/audit/labels.ts", import.meta.url),
      "utf8",
    );
    const catalog = readFileSync(new URL("../src/locales/id/messages.po", import.meta.url), "utf8");
    const translated = new Set(
      [...catalog.matchAll(/^msgid "(.+)"\nmsgstr ".+"$/gm)].map((m) => m[1]!),
    );
    const labels = [...source.matchAll(/^\s+"[a-z_]+\.[a-z_]+": msg`([^`]+)`/gm)].map((m) => m[1]!);
    expect(labels.length).toBeGreaterThan(60);
    expect(labels.filter((label) => !translated.has(label))).toEqual([]);
  });

  test("uses one Indonesian word per thing and no waiting instructions", () => {
    const catalog = readFileSync(new URL("../src/locales/id/messages.po", import.meta.url), "utf8");
    const texts = [...catalog.matchAll(/^msgstr ((?:".*"\n?)+)/gm)]
      .map((m) => m[1]!.replace(/"\n"/g, "").trim().slice(1, -1))
      .map((text) => text.replace(/\{\w+\}|“[^”]*”/g, ""));
    expect(texts.length).toBeGreaterThan(1500);
    expect(texts.filter((text) => /\b(berkas|tasks?)\b/i.test(text))).toEqual([]);
    const sortOrder = /(terbaru|tertinggi|paling awal) dulu$/;
    expect(
      texts.filter((text) => /(?<!lebih )\bdulu\b/i.test(text) && !sortOrder.test(text)),
    ).toEqual([]);
  });

  test("falls back to the raw code", () => {
    expect(actionLabel(i18n, "unknown.action")).toBe("unknown.action");
  });
});
