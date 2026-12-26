import { expect } from "./journey";
import type { Journey } from "./journey";
import type { Locator, Page } from "@playwright/test";

export type DivisionRow = {
  name: string;
  score: number | null;
  achievement: string;
  kpisAtRisk: number;
};

export function divisionsRegion(page: Page, year: number): Locator {
  return page.getByRole("main").getByRole("region", { name: `Divisions ${year}` });
}

export async function readDivisionRows(j: Journey, page: Page, year: number): Promise<DivisionRow[]> {
  const region = divisionsRegion(page, year);
  const items = j.isMobile
    ? region.getByRole("list", { name: `Divisions ${year}` }).getByRole("listitem")
    : region.getByRole("table", { name: `Divisions ${year}` }).getByRole("rowgroup").nth(1).getByRole("row");
  const next = page.getByRole("main").getByRole("navigation", { name: "Divisions pages" }).getByRole("button", { name: "Next" });
  const rows: DivisionRow[] = [];
  for (let pageNo = 0; pageNo < 20; pageNo++) {
    await expect(items.first()).toBeVisible();
    for (let i = 0, n = await items.count(); i < n; i++) {
      const item = items.nth(i);
      const bar = item.getByRole("img", { name: /^Final score/ });
      const label = (await bar.count()) ? ((await bar.getAttribute("aria-label")) ?? "") : "";
      const parts = label.match(/^Final score (\d+)%: KPI achievement (\d+%), project points \+\d+(\.\d)?$/);
      const atRisk = ((await item.textContent()) ?? "").match(/(\d+) KPIs? at risk/);
      rows.push({
        name: ((await item.getByRole("link").first().textContent()) ?? "").trim(),
        score: parts ? Number(parts[1]) : null,
        achievement: parts?.[2] ?? "–",
        kpisAtRisk: Number(atRisk?.[1] ?? 0),
      });
    }
    if (!(await next.isVisible()) || !(await next.isEnabled())) break;
    await next.click();
    await j.settle(300);
  }
  return rows;
}

export function expectHighestScoreFirst(rows: DivisionRow[]) {
  expect(rows.length, "lebih dari satu divisi untuk dibandingkan").toBeGreaterThan(1);
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1]!, rows[i]!];
    expect(a.score ?? -1, `urutan: ${a.name} sebelum ${b.name}`).toBeGreaterThanOrEqual(b.score ?? -1);
    if (a.score === null && b.score === null) {
      expect(a.name.localeCompare(b.name, "en", { sensitivity: "base" }), `nama: ${a.name} sebelum ${b.name}`).toBeLessThanOrEqual(0);
    }
  }
}
