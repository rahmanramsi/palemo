import type { Locator, Page } from "@playwright/test";
import { definitionOf } from "./facts";
import { expect } from "./journey";

export type ScoreNumbers = { kpi: number; projects: number; final: number };

const percentIn = (text: string) => {
  const m = text.match(/(\d+(?:\.\d+)?)%/);
  if (!m) throw new Error(`Persen tidak ditemukan: "${text}"`);
  return Number(m[1]);
};

function scoreFact(page: Page, label: string): Locator {
  return definitionOf(page.getByRole("main"), label);
}

export async function readScore(page: Page): Promise<ScoreNumbers> {
  const final = page.getByRole("main").getByText("Final score", { exact: true }).first().locator("xpath=..");
  await expect(final).toContainText("%");
  const points = ((await scoreFact(page, "Project points").textContent()) ?? "").match(/\+?(\d+(?:\.\d+)?)/);
  return {
    kpi: percentIn((await scoreFact(page, "KPI achievement").textContent()) ?? ""),
    projects: points ? Number(points[1]) : 0,
    final: percentIn((await final.textContent()) ?? ""),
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
