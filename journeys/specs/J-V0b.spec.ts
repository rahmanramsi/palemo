import { latestQuarterWithActual } from "../lib/calendar";
import { openGoals, openObjective, openPanelPage } from "../lib/division";
import { cellUnder } from "../lib/facts";
import { expect, test } from "../lib/journey";

test("J-V0b Memperbarui nilai periode KPI dan melihat capaian", async ({ j, page }) => {
  await j.login("supervisor");
  const objectiveName = "Menjaga layanan operasional tepat waktu";
  const kpiName = "Skor kepuasan pelanggan";
  const objectiveBar = page.getByRole("main").getByRole("complementary", { name: "Details" }).getByRole("progressbar", { name: "Achievement", exact: true });
  const kpiBar = page.getByRole("progressbar", { name: `Achievement of ${kpiName}` });
  const periods = page.getByRole("table", { name: "Periods" });
  const quarter = latestQuarterWithActual();
  const row = periods.getByRole("row", { name: new RegExp(`^${quarter}`) });
  let objectiveBefore = "";
  let kpiBefore = "";
  let actualBefore = "";
  let newValue = "";

  async function openKpiPage() {
    await page.getByRole("main").getByRole("region", { name: /^KPIs/ }).getByRole("link", { name: kpiName, exact: true }).click();
    await openPanelPage(page, kpiName);
  }

  await j.step(1, "Goals › objective › Open page › KPI Skor kepuasan pelanggan › Open page", async () => {
    await openGoals(j);
    await openObjective(page, objectiveName);
    await openPanelPage(page, objectiveName);
    await expect(objectiveBar).toHaveAttribute("aria-valuetext", /%/);
    objectiveBefore = (await objectiveBar.getAttribute("aria-valuetext")) ?? "";
    await openKpiPage();
    await expect(kpiBar).toHaveAttribute("aria-valuetext", /%/);
    kpiBefore = (await kpiBar.getAttribute("aria-valuetext")) ?? "";
    actualBefore = ((await (await cellUnder(periods, row, "Actual to date")).textContent()) ?? "").trim();
  });

  await j.step(2, `Tabel Periods: Edit actual ${quarter}, ubah nilainya, simpan`, async () => {
    await page.getByRole("button", { name: `Edit actual for ${quarter}` }).click();
    const dialog = page.getByRole("dialog", { name: "Edit actual" });
    const value = dialog.getByRole("textbox", { name: /^Value/ });
    newValue = (await value.inputValue()) === "3.7" ? "4.4" : "3.7";
    await value.fill(newValue);
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
    await expect(await cellUnder(periods, row, "Actual")).toContainText(`${newValue} skor`);
    await expect(await cellUnder(periods, row, "Actual to date")).not.toHaveText(actualBefore);
    await expect(kpiBar).not.toHaveAttribute("aria-valuetext", kpiBefore);
    await expect(page.getByRole("img", { name: "Actual to date and expected value per period" })).toBeVisible();
  });

  await j.step(3, "Kembali ke objective lewat breadcrumb: capaian objective berubah", async () => {
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: objectiveName }).click();
    await expect(page.getByRole("heading", { level: 1, name: objectiveName })).toBeVisible();
    await expect(objectiveBar).not.toHaveAttribute("aria-valuetext", objectiveBefore);
  });

  await j.step(4, "Muat ulang: capaian objective dan nilai periode tetap", async () => {
    await j.reload();
    await expect(objectiveBar).not.toHaveAttribute("aria-valuetext", objectiveBefore);
    const objectiveAfter = await objectiveBar.getAttribute("aria-valuetext");
    await openKpiPage();
    await expect(await cellUnder(periods, row, "Actual")).toContainText(`${newValue} skor`);
    await expect(kpiBar).not.toHaveAttribute("aria-valuetext", kpiBefore);
    expect(objectiveAfter).not.toBe(objectiveBefore);
  });
});
