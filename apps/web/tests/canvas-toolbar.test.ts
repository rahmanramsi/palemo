import { expect, test } from "bun:test";

import {
  isLinkShortcut,
  shortcutAttribute,
  shortcutLabel,
} from "@/features/knowledge/canvas/shortcuts";
import { unitsThatDoNotFit, type FitUnit } from "@/features/knowledge/canvas/toolbar-fit";

const unit = (id: string, group: number, priority: number): FitUnit => ({
  id,
  group,
  priority,
  width: 100,
});
const units = [unit("a", 0, 1), unit("b", 0, 3), unit("c", 1, 2)];
const space = (available: number) => ({ available, gap: 2, separator: 13, more: 40 });

test("a row that fits hides nothing and needs no room for the menu", () => {
  expect(unitsThatDoNotFit(units, space(315))).toEqual([]);
});

test("the least important units leave first, whatever their place", () => {
  expect(unitsThatDoNotFit(units, space(314))).toEqual(["b"]);
  expect(unitsThatDoNotFit(units, space(255))).toEqual(["b"]);
  expect(unitsThatDoNotFit(units, space(254))).toEqual(["b", "c"]);
});

test("a very narrow row moves everything into the menu", () => {
  expect(unitsThatDoNotFit(units, space(50))).toEqual(["a", "b", "c"]);
});

test("shortcuts are written the way each system writes them", () => {
  expect(shortcutLabel("Mod+Shift+I", true)).toBe("⇧⌘I");
  expect(shortcutLabel("Mod+Shift+I", false)).toBe("Ctrl+Shift+I");
  expect(shortcutAttribute("Mod+B", true)).toBe("Meta+B");
  expect(shortcutAttribute("Mod+B", false)).toBe("Control+B");
});

test("the link shortcut leaves other key combinations alone", () => {
  const mod =
    typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "metaKey" : "ctrlKey";
  const press = (keys: object) =>
    isLinkShortcut({
      key: "k",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      ...keys,
    } as KeyboardEvent);
  expect(press({ [mod]: true })).toBe(true);
  expect(press({ [mod]: true, key: "K" })).toBe(true);
  expect(press({})).toBe(false);
  expect(press({ [mod]: true, shiftKey: true })).toBe(false);
  expect(press({ [mod]: true, altKey: true })).toBe(false);
});
