import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";

import { OUT } from "./paths";

export const PRIMARY_PER_VIEW = 1;
export const SAME_HELP_PER_SCREEN = 1;

export interface ScreenBudget {
  primary: string[];
  duplicateHelp: string[];
}

export async function measureScreenBudget(page: Page): Promise<ScreenBudget | null> {
  return page
    .evaluate(() => {
      const visible = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
      };
      const overlays = Array.from(document.querySelectorAll('[role="dialog"],[role="alertdialog"]')).filter(visible);
      const root = overlays.at(-1) ?? document.querySelector("main");
      if (!root) return { primary: [], duplicateHelp: [] };
      const insideOtherOverlay = (el: Element) => root.tagName === "MAIN" && el.closest('[role="dialog"],[role="alertdialog"]');
      const primary = Array.from(root.querySelectorAll("a,button"))
        .filter((el) => (el.getAttribute("class") ?? "").includes("hover:bg-primary-hover"))
        .filter((el) => visible(el) && !insideOtherOverlay(el))
        .map((el) => (el.textContent ?? "").trim() || el.getAttribute("aria-label") || "?");
      const counts = new Map<string, number>();
      for (const el of Array.from(root.querySelectorAll<HTMLButtonElement>("button[aria-label]"))) {
        const label = el.getAttribute("aria-label") ?? "";
        if (!/^(About|Tentang) /.test(label) || !visible(el) || insideOtherOverlay(el)) continue;
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
      const duplicateHelp = Array.from(counts).filter(([, n]) => n > 1).map(([label, n]) => `${label} ×${n}`);
      return { primary, duplicateHelp };
    })
    .catch(() => null);
}

export function recordScreenBudget(journey: string, project: string, step: string | number, budget: ScreenBudget | null) {
  if (!budget) return;
  const over = budget.primary.length > PRIMARY_PER_VIEW || budget.duplicateHelp.length > 0;
  if (!over) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.appendFileSync(
    path.join(OUT, "screen-budget.jsonl"),
    JSON.stringify({ journey, project, step, primary: budget.primary, duplicateHelp: budget.duplicateHelp }) + "\n",
  );
}
