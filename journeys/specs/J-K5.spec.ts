import type { Page } from "@playwright/test";
import { createObjective, openMyDivision } from "../lib/division";
import { expect, test } from "../lib/journey";

const kpiItem = (page: Page, name: string) => {
  const kpis = page.getByRole("region", { name: "KPIs" });
  return kpis.getByRole("row").or(kpis.getByRole("listitem")).filter({ hasText: name });
};

test("J-K5 Menandai KPI hanya dipantau", async ({ j, page }) => {
  await j.login("supervisor");
  const objective = j.uid("objective K5");
  const kpiA = `${objective} · KPI A`;
  const kpiB = `${objective} · KPI B`;
  const bar = page.getByRole("progressbar", { name: "Achievement", exact: true });
  const source = page.getByRole("main").getByText(/^Measured \d+ of \d+ KPIs?/);
  let before = "";

  await j.step(1, "Siapkan objective JRN dengan dua KPI dan realisasi (50 dan 80); \"Measured 1 of 2\" selama KPI B belum terisi", async () => {
    await openMyDivision(j);
    await createObjective(page, "Layanan andal", objective);
    for (const [name, value] of [
      [kpiA, "50"],
      [kpiB, "80"],
    ]) {
      await page.getByRole("region", { name: "KPIs" }).getByRole("link", { name: "Add KPI" }).first().click();
      await page.getByRole("textbox", { name: /^KPI name/ }).fill(name);
      await page.getByRole("textbox", { name: "Starting value" }).fill("0");
      await page.getByRole("textbox", { name: "Target" }).fill("100");
      await page.getByRole("main").getByRole("button", { name: "Add KPI", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
      if (name === kpiB) await expect(source).toHaveText(/^Measured 1 of 2 KPIs/);
      await kpiItem(page, name).getByRole("button", { name: `Actions for ${name}`, exact: true }).click();
      await page.getByRole("menuitem", { name: "Record actual", exact: true }).click();
      const checkin = page.getByRole("dialog", { name: "Record actual" });
      await checkin.getByRole("textbox", { name: /^Value/ }).fill(value);
      await checkin.getByRole("button", { name: "Save actual" }).click();
      await expect(checkin).toBeHidden();
    }
  });

  await j.step(2, "Semua KPI terukur: capaian objective tampil tanpa cakupan \"Measured\"", async () => {
    await expect(bar).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(source).toHaveCount(0);
    before = (await bar.getAttribute("aria-valuetext")) ?? "";
  });

  await j.step(3, "Edit KPI B: centang \"Monitoring only\", simpan", async () => {
    await page.getByRole("button", { name: `Actions for ${kpiB}` }).click();
    await page.getByRole("menuitem", { name: "Edit KPI" }).click();
    await expect(page.getByRole("textbox", { name: /^KPI name/ })).toHaveValue(kpiB);
    await page.getByRole("checkbox", { name: "Monitoring only" }).check();
    await page.getByRole("main").getByRole("button", { name: /^Save/ }).click();
    await expect(page.getByText("KPI saved")).toBeVisible();
  });

  await j.step(4, "Kembali ke objective: KPI B tanpa capaian, capaian objective berubah", async () => {
    await expect(page.getByRole("heading", { level: 1, name: objective })).toBeVisible();
    await expect(kpiItem(page, kpiB)).toContainText("Not scored");
    await expect(kpiItem(page, kpiB).getByRole("progressbar")).toHaveCount(0);
    await expect(kpiItem(page, kpiA).getByRole("progressbar", { name: `Achievement of ${kpiA}` })).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(bar).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(bar).not.toHaveAttribute("aria-valuetext", before);
    await expect(source).toHaveCount(0);
  });

  await j.step(5, "Muat ulang: capaian tetap", async () => {
    await j.reload();
    await expect(kpiItem(page, kpiB)).toContainText("Not scored");
    await expect(kpiItem(page, kpiB).getByRole("progressbar")).toHaveCount(0);
    await expect(bar).toHaveAttribute("aria-valuetext", /\d+%/);
    await expect(bar).not.toHaveAttribute("aria-valuetext", before);
    await expect(source).toHaveCount(0);
  });
});
