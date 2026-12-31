import { describe, expect, test } from "bun:test";

import { overlayBarClearance, toastBarClearance } from "@/components/ui/toast-clearance";

const rect = (top: number, height: number) => ({ top, bottom: top + height, height });

describe("toast clearance above sticky bars", () => {
  test("clears a decision bar resting above the viewport bottom on a short page", () => {
    expect(toastBarClearance([rect(646, 62)], 800)).toBe(166);
  });

  test("clears a bar stuck to the viewport bottom", () => {
    expect(toastBarClearance([rect(728, 72)], 800)).toBe(84);
  });

  test("uses the highest visible bar", () => {
    expect(toastBarClearance([rect(728, 72), rect(600, 60)], 800)).toBe(212);
  });

  test("ignores hidden and off-screen bars", () => {
    expect(toastBarClearance([rect(500, 0), rect(900, 60), rect(-80, 60)], 800)).toBe(0);
  });

  test("is zero without bars", () => {
    expect(toastBarClearance([], 800)).toBe(0);
  });
});

describe("toast clearance above overlay footers", () => {
  const bar = (top: number, left: number, right: number, height = 60) => ({
    ...rect(top, height),
    left,
    right,
  });
  const toast = { left: 16, right: 344, height: 62, clearance: 16 };

  test("rises above a footer at the bottom of a phone drawer", () => {
    expect(overlayBarClearance([bar(740, 0, 360)], toast, 800)).toBe(72);
  });

  test("stays put beside a centred dialog", () => {
    const beside = { left: 880, right: 1264, height: 62, clearance: 16 };
    expect(overlayBarClearance([bar(740, 384, 860)], beside, 800)).toBe(16);
  });

  test("stays put below the footer of a short dialog", () => {
    expect(overlayBarClearance([bar(500, 0, 360)], toast, 800)).toBe(16);
  });

  test("clears stacked footers and ignores hidden ones", () => {
    const stacked = [bar(660, 0, 360), bar(740, 0, 360), bar(700, 0, 360, 0)];
    expect(overlayBarClearance(stacked, toast, 800)).toBe(152);
  });
});
