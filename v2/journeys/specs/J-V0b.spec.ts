import { expect, test } from "../lib/journey";

test("J-V0b Memperbarui nilai periode KPI dan melihat capaian", async ({ j, page }) => {
  await j.login("supervisor");
  const objectiveName = "Menjaga layanan operasional tepat waktu";
  const kpiName = "Skor kepuasan pelanggan";
  const objectiveBar = page.getByRole("progressbar", { name: "Achievement", exact: true });
  const kpiBar = page.getByRole("progressbar", { name: `Achievement of ${kpiName}` });
  let objectiveBefore = "";
  let kpiBefore = "";
  let actualBefore = "";
  let newValue = "";

  await j.step(1, "Objectives › objective misi 3 › buka KPI Skor kepuasan pelanggan", async () => {
    await page
      .getByRole("region", { name: /^Mission 3 · Layanan andal/ })
      .getByRole("link", { name: objectiveName })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: objectiveName })).toBeVisible();
    await expect(objectiveBar).toHaveAttribute("aria-valuetext", /%/);
    objectiveBefore = (await objectiveBar.getAttribute("aria-valuetext")) ?? "";
    await page.getByRole("region", { name: "KPIs" }).getByRole("link", { name: kpiName }).click();
    await expect(page.getByRole("heading", { level: 1, name: kpiName })).toBeVisible();
    await expect(kpiBar).toHaveAttribute("aria-valuetext", /%/);
    kpiBefore = (await kpiBar.getAttribute("aria-valuetext")) ?? "";
    const q3 = page.getByRole("table", { name: "Periods" }).getByRole("row", { name: /^Q3 2026/ });
    actualBefore = ((await q3.getByRole("cell").nth(2).textContent()) ?? "").trim();
  });

  await j.step(2, "Tabel Periods: Edit actual Q3 2026, ubah nilainya, simpan", async () => {
    await page.getByRole("button", { name: "Edit actual for Q3 2026" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit actual" });
    const value = dialog.getByRole("textbox", { name: /^Value/ });
    newValue = (await value.inputValue()) === "3.7" ? "4.4" : "3.7";
    await value.fill(newValue);
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
    const q3 = page.getByRole("table", { name: "Periods" }).getByRole("row", { name: /^Q3 2026/ });
    await expect(q3.getByRole("cell").nth(1)).toContainText(`${newValue} skor`);
    await expect(q3.getByRole("cell").nth(2)).not.toHaveText(actualBefore);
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
    await page.getByRole("region", { name: "KPIs" }).getByRole("link", { name: kpiName }).click();
    const q3 = page.getByRole("table", { name: "Periods" }).getByRole("row", { name: /^Q3 2026/ });
    await expect(q3.getByRole("cell").nth(1)).toContainText(`${newValue} skor`);
    await expect(kpiBar).not.toHaveAttribute("aria-valuetext", kpiBefore);
    expect(objectiveAfter).not.toBe(objectiveBefore);
  });
});
