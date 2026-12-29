import { describe, expect, test } from "bun:test";

import { opensEditor } from "@/features/tasks/inline/text-click";
import { hiddenBelow } from "@/features/tasks/inline/use-reachable-with-keyboard";

const click = { button: 0, modified: false, onInteractive: false, selectedText: "" };

describe("opensEditor", () => {
  test("a plain click on text opens the editor", () => {
    expect(opensEditor(click)).toBe(true);
  });

  test("links, selections, modified and other buttons do not", () => {
    expect(opensEditor({ ...click, onInteractive: true })).toBe(false);
    expect(opensEditor({ ...click, selectedText: "word" })).toBe(false);
    expect(opensEditor({ ...click, modified: true })).toBe(false);
    expect(opensEditor({ ...click, button: 1 })).toBe(false);
  });
});

describe("hiddenBelow", () => {
  test("scrolls only what the keyboard covers", () => {
    expect(hiddenBelow(500, 400)).toBe(112);
    expect(hiddenBelow(300, 400)).toBe(0);
  });
});
