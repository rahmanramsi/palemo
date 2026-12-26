import { expect, test } from "../lib/journey";
import type { Locator } from "@playwright/test";
import { startInDivision } from "../lib/division";
import { divisionsRegion, expectHighestScoreFirst, readDivisionRows, type DivisionRow } from "../lib/overview";

test("J-M6 Membandingkan peringkat divisi antartahun", async ({ j, page }) => {
  await j.login("manager");
  await startInDivision(j, "Operations");
  const main = page.getByRole("main");
  const thisYear = new Date().getFullYear();
  const nextYear = thisYear + 1;
  let ranking: DivisionRow[] = [];

  await j.step(1, `Performance ${thisYear}: divisi berurutan menurut nilai akhir`, async () => {
    await expect(main.getByRole("heading", { level: 1, name: "Performance" })).toBeVisible();
    await main.getByRole("button", { name: "How to read" }).click();
    await expect(page.getByRole("dialog", { name: "How to read" }).getByText("Highest final score first")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(async () => {
      const rows = await readDivisionRows(j, page, thisYear);
      expectHighestScoreFirst(rows);
      expect(rows.some((r) => r.score !== null), "nilai akhir tampil").toBe(true);
    }).toPass({ timeout: 30_000 });
  });

  await j.step(2, `Ganti Year ke ${nextYear}: tabel dan peringkat ikut tahun itu`, async () => {
    await main.getByRole("combobox", { name: "Year" }).click();
    await page.getByRole("option", { name: String(nextYear), exact: true }).click();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    await expect(async () => {
      ranking = await readDivisionRows(j, page, nextYear);
      expectHighestScoreFirst(ranking);
    }).toPass({ timeout: 30_000 });
  });

  await j.step(3, `Muat ulang: tahun ${nextYear} dan peringkat tetap`, async () => {
    await j.reload();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    await expect(async () => {
      const again = await readDivisionRows(j, page, nextYear);
      expectHighestScoreFirst(again);
      expect(again.map((r) => r.name)).toEqual(ranking.map((r) => r.name));
      ranking = again;
    }).toPass({ timeout: 30_000 });
  });

  await j.step(4, `Buka divisi peringkat teratas ${nextYear}: Ringkasan tahun yang sama, angka sama dengan baris`, async () => {
    const top = ranking[0]!;
    await divisionsRegion(page, nextYear).getByRole("link", { name: top.name, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: `${top.name} performance` })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    if (top.score !== null) await expect(statTile("KPI achievement")).toContainText(top.achievement);
    await expectTileAtRisk("KPI achievement", top.kpisAtRisk);
  });

  await j.step(5, `Kembali ke Performance lewat breadcrumb: tahun ${nextYear} tetap dipilih`, async () => {
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Performance", exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Performance" })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Year" })).toHaveText(new RegExp(`^${nextYear}`));
    await expect(divisionsRegion(page, nextYear)).toBeVisible();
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
