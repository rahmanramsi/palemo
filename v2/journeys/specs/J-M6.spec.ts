import { expect, test } from "../lib/journey";
import type { Locator } from "@playwright/test";
import { startInDivision } from "../lib/division";

type DivisionRow = {
  name: string;
  objectiveAchievement: string;
  kpiAchievement: string;
  objectivesAtRisk: number;
  kpisAtRisk: number;
  tier: number;
};

function countOf(text: string, label: "at risk" | "late"): number {
  return Number(text.match(new RegExp(`(\\d+) ${label}`))?.[1] ?? 0);
}

test("J-M6 Membandingkan peringkat divisi antartahun", async ({ j, page }) => {
  await j.login("manager");
  await startInDivision(j, "Operations");
  const main = page.getByRole("main");
  const thisYear = new Date().getFullYear();
  const nextYear = thisYear + 1;
  let ranking: DivisionRow[] = [];

  function region(year: number): Locator {
    return main.getByRole("region", { name: `Divisions ${year}` });
  }

  async function readRanking(year: number): Promise<DivisionRow[]> {
    const rows: DivisionRow[] = [];
    const next = main.getByRole("navigation", { name: "Divisions pages" }).getByRole("button", { name: "Next" });
    for (let pageNo = 0; pageNo < 20; pageNo++) {
      const items = region(year).getByRole("table", { name: `Divisions ${year}` }).getByRole("rowgroup").nth(1).getByRole("row");
      await expect(items.first()).toBeVisible();
      for (let i = 0, n = await items.count(); i < n; i++) {
        const item = items.nth(i);
        const cell = async (k: number) => ((await item.getByRole("cell").nth(k).textContent()) ?? "").trim();
        const [objectives, kpis, projects] = [await cell(2), await cell(3), await cell(4)];
        const late = countOf(objectives, "late") + countOf(kpis, "late") + countOf(projects, "late");
        const atRisk = countOf(objectives, "at risk") + countOf(kpis, "at risk") + countOf(projects, "at risk");
        rows.push({
          name: ((await item.getByRole("rowheader").textContent()) ?? "").trim(),
          objectiveAchievement: (await item.getByRole("progressbar", { name: "Objective achievement" }).getAttribute("aria-valuetext")) ?? "–",
          kpiAchievement: (await item.getByRole("progressbar", { name: "KPI achievement" }).getAttribute("aria-valuetext")) ?? "–",
          objectivesAtRisk: countOf(objectives, "at risk"),
          kpisAtRisk: countOf(kpis, "at risk"),
          tier: late > 0 ? 2 : atRisk > 0 ? 1 : 0,
        });
      }
      if (!(await next.isVisible()) || !(await next.isEnabled())) break;
      await next.click();
      await j.settle(300);
    }
    return rows;
  }

  function expectRankedByRiskThenName(rows: DivisionRow[]) {
    expect(rows.length, "lebih dari satu divisi untuk dibandingkan").toBeGreaterThan(1);
    for (let i = 1; i < rows.length; i++) {
      const [a, b] = [rows[i - 1]!, rows[i]!];
      expect(a.tier, `peringkat: ${a.name} sebelum ${b.name}`).toBeGreaterThanOrEqual(b.tier);
      if (a.tier === b.tier) {
        expect(a.name.localeCompare(b.name, "en", { sensitivity: "base" }), `nama: ${a.name} sebelum ${b.name}`).toBeLessThanOrEqual(0);
      }
    }
  }

  await j.step(1, `Performance ${thisYear}: peringkat divisi sesuai angka risiko`, async () => {
    await expect(main.getByRole("heading", { level: 1, name: "Performance" })).toBeVisible();
    await main.getByRole("button", { name: "How to read" }).click();
    await expect(page.getByRole("dialog", { name: "How to read" }).getByText("Late first, then at risk, then by name")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(async () => {
      const rows = await readRanking(thisYear);
      expectRankedByRiskThenName(rows);
      expect(rows[0]!.tier, `divisi teratas ${thisYear} punya item terlambat atau berisiko`).toBeGreaterThan(0);
      expect(rows.some((r) => r.objectiveAchievement !== "–"), "capaian objective tampil").toBe(true);
    }).toPass({ timeout: 30_000 });
  });

  await j.step(2, `Ganti Year ke ${nextYear}: tabel, kartu, dan peringkat ikut tahun itu`, async () => {
    await main.getByRole("combobox", { name: "Year" }).click();
    await page.getByRole("option", { name: String(nextYear), exact: true }).click();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    await expect(main.getByRole("heading", { level: 2, name: `Objectives ${nextYear}` })).toBeVisible();
    await expect(main.getByRole("heading", { level: 2, name: `KPIs ${nextYear}` })).toBeVisible();
    await expect(async () => {
      ranking = await readRanking(nextYear);
      expectRankedByRiskThenName(ranking);
    }).toPass({ timeout: 30_000 });
  });

  await j.step(3, `Muat ulang: tahun ${nextYear} dan peringkat tetap`, async () => {
    await j.reload();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    await expect(async () => {
      const again = await readRanking(nextYear);
      expectRankedByRiskThenName(again);
      expect(again.map((r) => r.name)).toEqual(ranking.map((r) => r.name));
      ranking = again;
    }).toPass({ timeout: 30_000 });
  });

  await j.step(4, `Buka divisi peringkat teratas ${nextYear}: Ringkasan tahun yang sama, angka sama dengan baris`, async () => {
    const top = ranking[0]!;
    await region(nextYear).getByRole("link", { name: top.name, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: `${top.name} performance` })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    await expect(statTile("Objective achievement")).toContainText(top.objectiveAchievement);
    await expect(statTile("KPI achievement")).toContainText(top.kpiAchievement);
    await expectTileAtRisk("Objective achievement", top.objectivesAtRisk);
    await expectTileAtRisk("KPI achievement", top.kpisAtRisk);
  });

  await j.step(5, `Kembali ke Performance lewat breadcrumb: tahun ${nextYear} tetap dipilih`, async () => {
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Performance", exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Performance" })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    await expect(region(nextYear)).toBeVisible();
  });

  function statTile(label: string): Locator {
    return main.getByText(label, { exact: true }).first().locator("xpath=../..");
  }

  async function expectTileAtRisk(heading: string, count: number) {
    const tile = statTile(heading);
    if (count > 0) await expect(tile.getByText(new RegExp(`^${count} at risk$`))).toBeVisible();
    else await expect(tile.getByText(/^\d+ at risk$/)).toHaveCount(0);
  }

});
