import type { Locator, Page } from "@playwright/test";
import { expect } from "./journey";

export type ScoreNumbers = { kpi: number; projects: number; final: number };

const percentIn = (text: string) => {
  const m = text.match(/(\d+(?:\.\d+)?)%/);
  if (!m) throw new Error(`Persen tidak ditemukan: "${text}"`);
  return Number(m[1]);
};

function scoreTile(page: Page, label: string): Locator {
  return page.getByRole("main").getByText(label, { exact: true }).first().locator("xpath=../..");
}

export async function readScore(page: Page): Promise<ScoreNumbers> {
  await expect(scoreTile(page, "Final score")).toContainText("%");
  const text = async (label: string) => (await scoreTile(page, label).textContent()) ?? "";
  const points = (await text("Projects")).match(/\+?(\d+(?:\.\d+)?)/);
  return {
    kpi: percentIn(await text("KPI")),
    projects: points ? Number(points[1]) : 0,
    final: percentIn(await text("Final score")),
  };
}

export async function readSetPreview(dialog: Locator): Promise<ScoreNumbers> {
  await expect(dialog).toContainText(/Calculated score\s*[\d.]+%/);
  const text = (await dialog.textContent()) ?? "";
  const after = (label: string) => text.slice(text.indexOf(label) + label.length);
  const points = after("Project points").match(/^\s*\+?(\d+(?:\.\d+)?)/);
  return {
    kpi: percentIn(after("KPI achievement")),
    projects: points ? Number(points[1]) : 0,
    final: percentIn(after("Calculated score")),
  };
}

export function scoreKpiRow(page: Page, kpi: string): Locator {
  return page.getByRole("main").getByRole("table", { name: "KPIs", exact: true }).getByRole("row").filter({ hasText: kpi });
}

export function personRow(page: Page, name: string): Locator {
  return page.getByRole("main").getByRole("table", { name: "People", exact: true }).getByRole("row").filter({ has: page.getByRole("link", { name, exact: true }) });
}
