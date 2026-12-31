import { expectPanel, openPanelPage } from "./division";
import { expect } from "./journey";
import type { Journey } from "./journey";
import type { Locator, Page } from "@playwright/test";

export type DivisionRow = {
  name: string;
  score: number | null;
  achievement: string;
};

export function divisionsTable(page: Page, year?: number): Locator {
  const main = page.getByRole("main");
  const name = year === undefined ? /^Divisions \d{4}$/ : `Divisions ${year}`;
  return main.getByRole("table", { name }).or(main.getByRole("list", { name })).filter({ visible: true });
}

export async function openDivisionPerformance(page: Page, division: string, year?: number): Promise<void> {
  await divisionsTable(page, year).getByRole("link", { name: division, exact: true }).click();
  await expectPanel(page, division);
  await openPanelPage(page, division, `${division} performance`);
}

export async function readDivisionRows(j: Journey, page: Page, year: number): Promise<DivisionRow[]> {
  const table = divisionsTable(page, year);
  const items = j.isMobile ? table.getByRole("listitem") : table.getByRole("rowgroup").nth(1).getByRole("row");
  const next = page.getByRole("main").getByRole("navigation", { name: "Divisions pages" }).getByRole("button", { name: "Next" });
  const busy = page.getByRole("main").locator('[aria-busy="true"]');
  const rows: DivisionRow[] = [];
  for (let pageNo = 0; pageNo < 20; pageNo++) {
    await expect(items.first()).toBeVisible();
    await expect(busy).toHaveCount(0);
    for (let i = 0, n = await items.count(); i < n; i++) {
      const item = items.nth(i);
      const bar = item.getByRole("img", { name: /^Final score/ });
      const label = (await bar.count()) ? ((await bar.getAttribute("aria-label")) ?? "") : "";
      const parts = label.match(/^Final score (\d+)%: KPI achievement (\d+%), project points \+\d+(\.\d)?$/);
      rows.push({
        name: ((await item.getByRole("link").first().textContent()) ?? "").trim(),
        score: parts ? Number(parts[1]) : null,
        achievement: parts?.[2] ?? "–",
      });
    }
    if (!(await next.isVisible()) || !(await next.isEnabled())) break;
    await next.click();
    await j.settle(300);
  }
  await expect(busy).toHaveCount(0);
  expect(new Set(rows.map((r) => r.name)).size, "tiap divisi terbaca sekali").toBe(rows.length);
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
