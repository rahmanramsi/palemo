import ExcelJS from "exceljs";
import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../lib/journey";

const YEAR = new Date().getFullYear() + 1;
const PIC_EMAIL = "supervisor@palemo.test";
const PIC_NAME = "Dev Supervisor";
const MISSION = "Misi 1: JRN layanan cepat";
const OBJECTIVES = ["JRN objective layanan", "JRN objective tim"];
const KPIS = [
  { objective: 0, name: "JRN KPI tiket selesai", target: 120, unit: "tiket", frequency: "Bulanan", shownTarget: "120 tiket", shownFrequency: "Monthly" },
  { objective: 0, name: "JRN KPI skor layanan", target: 4.5, unit: "skor", frequency: "Kuartal", shownTarget: "4.5 skor", shownFrequency: "Quarterly" },
  { objective: 1, name: "JRN KPI sesi pelatihan", target: 6, unit: "sesi", frequency: "Tahunan", shownTarget: "6 sesi", shownFrequency: "Yearly" },
];

async function fillTemplate(templatePath: string, outPath: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(templatePath);
  const vision = wb.getWorksheet("Visi Misi Objective")!;
  vision.getCell("A6").value = MISSION;
  vision.getCell("B6").value = "Permintaan layanan diselesaikan cepat dan tuntas.";
  expect(vision.getCell("A7").value, "template: header objective di baris 7").toBe("Objective");
  OBJECTIVES.forEach((name, i) => {
    vision.getCell(`A${8 + i}`).value = `${i + 1}. ${name}`;
    vision.getCell(`B${8 + i}`).value = `Pernyataan ${name}`;
    vision.getCell(`C${8 + i}`).value = "Misi 1";
  });
  const detail = wb.getWorksheet("KPI Detail")!;
  const header = (detail.getRow(3).values as unknown[]).map((v) => String(v ?? ""));
  const col = (name: string) => {
    const i = header.indexOf(name);
    expect(i, `template: kolom "${name}"`).toBeGreaterThan(0);
    return i;
  };
  KPIS.forEach((k, i) => {
    const row = detail.getRow(4 + i);
    row.getCell(col("No")).value = i + 1;
    row.getCell(col("Objective")).value = `${k.objective + 1}. ${OBJECTIVES[k.objective]}`;
    row.getCell(col("KPI")).value = k.name;
    row.getCell(col("Target Numerik")).value = k.target;
    row.getCell(col("Arah")).value = "Min";
    row.getCell(col("PIC")).value = PIC_EMAIL;
    row.getCell(col("Frekuensi")).value = k.frequency;
    row.getCell(col("Satuan")).value = k.unit;
    row.getCell(col("Sumber aktual")).value = "Realisasi";
    row.commit();
  });
  wb.getWorksheet("KPI Utama")!.getCell("B2").value = YEAR;
  await wb.xlsx.writeFile(outPath);
}

async function reviseTarget(exportPath: string, outPath: string, kpi: string, target: number) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(exportPath);
  const detail = wb.getWorksheet("KPI Detail")!;
  const header = (detail.getRow(3).values as unknown[]).map((v) => String(v ?? ""));
  const kpiCol = header.indexOf("KPI");
  const targetCol = header.indexOf("Target Numerik");
  let hits = 0;
  detail.eachRow((row, n) => {
    if (n > 3 && row.getCell(kpiCol).value === kpi) {
      row.getCell(targetCol).value = target;
      hits++;
    }
  });
  expect(hits, `baris "${kpi}" di file ekspor`).toBe(1);
  await wb.xlsx.writeFile(outPath);
}

test("J-K9 Merevisi target KPI massal lewat ekspor dan impor Excel", async ({ j, page }) => {
  const division = `${j.uid("revisi target")} ${j.project}`;
  const main = page.getByRole("main");
  const workDir = test.info().outputPath("xlsx");
  const seeded = `${workDir}/KPI ${YEAR} awal.xlsx`;
  const revised = `${workDir}/KPI ${YEAR} revisi.xlsx`;
  const revisedKpi = KPIS[1]!;
  const newTarget = 4.8;

  await j.login("admin");

  await j.step(1, `Admin membuat divisi "${division}" dengan supervisor Dev Supervisor`, async () => {
    await page.getByRole("button", { name: "Buat divisi" }).click();
    const create = page.getByRole("dialog", { name: "Buat divisi", exact: true });
    await create.getByRole("textbox", { name: /^Nama divisi/ }).fill(division);
    await create.getByRole("button", { name: "Buat divisi" }).click();
    await expect(create).toBeHidden();
    const heading = page.getByRole("heading", { level: 1, name: division });
    if (!(await heading.isVisible())) {
      await page.getByRole("searchbox", { name: "Cari" }).fill(division);
      await page.getByRole("table", { name: "Divisi" }).getByRole("link", { name: division, exact: true }).click();
    }
    await expect(heading).toBeVisible();
    await page.getByRole("button", { name: "Ubah supervisor" }).click();
    const sup = page.getByRole("dialog", { name: "Ubah supervisor", exact: true });
    await sup.getByRole("combobox", { name: "Supervisor" }).fill(PIC_NAME);
    await page.getByRole("option", { name: new RegExp(`^${PIC_NAME}`) }).click();
    await sup.getByRole("button", { name: "Simpan supervisor" }).click();
    await expect(sup).toBeHidden();
    await main.getByRole("button", { name: "Tentang divisi" }).click();
    await expect(main.getByRole("region", { name: "Tentang divisi" }).getByRole("definition").filter({ hasText: PIC_NAME })).toBeVisible();
    await j.account("Keluar");
  });

  await j.login("manager");

  await j.step(2, `Siapkan KPI ${YEAR} divisi itu lewat Import from Excel (3 KPI)`, async () => {
    await openDivision(page, j, division);
    await main.getByRole("button", { name: "More objective actions" }).click();
    await page.getByRole("menuitem", { name: "Import from Excel" }).click();
    await chooseYear(main.getByRole("region", { name: "File" }), page, YEAR);
    const download = page.waitForEvent("download");
    await main.getByRole("button", { name: "Download template" }).click();
    const template = await download;
    const templatePath = `${workDir}/${template.suggestedFilename()}`;
    await template.saveAs(templatePath);
    await fillTemplate(templatePath, seeded);
    await upload(page, main, seeded);
    await main.getByRole("button", { name: `Import into ${YEAR}` }).click();
    await expect(page.getByRole("region", { name: "Notifications" }).getByText("New 6 · Updated 0")).toBeVisible({ timeout: 20_000 });
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
  });

  await j.step(3, `Export Excel ${YEAR}, ubah target "${revisedKpi.name}" menjadi ${newTarget}`, async () => {
    await chooseYear(main, page, YEAR);
    const download = page.waitForEvent("download");
    await main.getByRole("button", { name: "More objective actions" }).click();
    await page.getByRole("menuitem", { name: "Export Excel" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`KPI ${division} ${YEAR}.xlsx`);
    await reviseTarget((await file.path())!, revised, revisedKpi.name, newTarget);
  });

  await j.step(4, "Import from Excel: unggah file revisi, pratinjau 1 Updated, sisanya Unchanged, 0 Error", async () => {
    await main.getByRole("button", { name: "More objective actions" }).click();
    await page.getByRole("menuitem", { name: "Import from Excel" }).click();
    await chooseYear(main.getByRole("region", { name: "File" }), page, YEAR);
    await upload(page, main, revised);
    const preview = main.getByRole("region", { name: "Preview" });
    await expectSummary(preview, { Mission: [0, 0, 1, 0], Objective: [0, 0, 2, 0], KPI: [0, 1, 2, 0] });
    const body = preview.getByRole("table", { name: "Rows per record type" }).getByRole("rowgroup").nth(1).getByRole("row");
    let updated = 0;
    for (let i = 0, n = await body.count(); i < n; i++) {
      await expect(body.nth(i).getByRole("cell").nth(0), "New").toHaveText("0");
      updated += Number(await body.nth(i).getByRole("cell").nth(1).textContent());
    }
    expect(updated, "tepat satu baris Updated").toBe(1);
    const row = preview.getByRole("table", { name: "Rows of the file" }).getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: `KPI ${revisedKpi.name}`, exact: true }) })
      .filter({ has: page.getByRole("cell", { name: /^KPI Detail Row \d+$/ }) });
    await expect(row).toContainText("Updated");
    await expect(row).toContainText(/Changes\s*Target/);
  });

  await j.step(5, `Konfirmasi "Import into ${YEAR}": impor selesai, New 0 · Updated 1 sama dengan pratinjau`, async () => {
    await main.getByRole("button", { name: `Import into ${YEAR}` }).click();
    const notice = page.getByRole("region", { name: "Notifications" });
    await expect(notice.getByText("Import complete")).toBeVisible({ timeout: 20_000 });
    await expect(notice.getByText("New 0 · Updated 1", { exact: true })).toBeVisible();
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
  });

  await j.step(6, `Detail KPI "${revisedKpi.name}": target ${newTarget} setelah muat ulang; KPI lain tetap`, async () => {
    await chooseYear(main, page, YEAR);
    await main.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "KPIs" }).click();
    await main.getByRole("table", { name: `KPIs ${YEAR}` }).getByRole("link", { name: revisedKpi.name, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: revisedKpi.name })).toBeVisible();
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: revisedKpi.name })).toBeVisible();
    await expect(definition(main, "Target")).toHaveText(`${newTarget} ${revisedKpi.unit}`);
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: division, exact: true }).click();
    await main.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "KPIs" }).click();
    const other = KPIS[0]!;
    await main.getByRole("table", { name: `KPIs ${YEAR}` }).getByRole("link", { name: other.name, exact: true }).click();
    await expect(definition(main, "Target")).toHaveText(other.shownTarget);
  });
});

async function openDivision(page: Page, j: { nav(label: string): Promise<void> }, name: string) {
  const main = page.getByRole("main");
  await j.nav("Divisions");
  await expect(main.getByRole("heading", { level: 1, name: "Divisions" })).toBeVisible();
  await main.getByRole("searchbox", { name: "Search" }).fill(name);
  await main.getByRole("table", { name: "Divisions" }).getByRole("link", { name, exact: true }).click();
  await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function chooseYear(scope: Locator, page: Page, year: number) {
  const select = scope.getByRole("combobox", { name: "Year" }).first();
  if (!new RegExp(`^${year}`).test(((await select.textContent()) ?? "").trim())) {
    await select.click();
    await page.getByRole("option", { name: String(year), exact: true }).click();
  }
  await expect(select).toHaveText(new RegExp(`^${year}`));
}

function definition(main: Locator, term: string): Locator {
  return main.getByRole("term").filter({ hasText: new RegExp(`^${term}$`) }).first().locator("xpath=following-sibling::*[1]");
}

async function upload(page: Page, main: Locator, path: string) {
  const chooser = page.waitForEvent("filechooser");
  await main.getByRole("button", { name: /^(Choose \.xlsx file|Choose another file)$/ }).click();
  await (await chooser).setFiles(path);
  await expect(main.getByRole("region", { name: "File" }).getByText(path.split("/").pop()!)).toBeVisible();
  await expect(main.getByRole("region", { name: "Preview" })).toBeVisible({ timeout: 20_000 });
}

async function expectSummary(preview: Locator, expected: Record<string, [number, number, number, number]>) {
  const table = preview.getByRole("table", { name: "Rows per record type" });
  for (const [record, counts] of Object.entries(expected)) {
    const cells = table.getByRole("row").filter({ has: preview.page().getByRole("rowheader", { name: record, exact: true }) }).getByRole("cell");
    for (const [i, label] of ["New", "Updated", "Unchanged", "Error"].entries()) {
      await expect(cells.nth(i), `${record} ${label}`).toHaveText(String(counts[i]));
    }
  }
  const body = table.getByRole("rowgroup").nth(1).getByRole("row");
  for (let i = 0, n = await body.count(); i < n; i++) {
    await expect(body.nth(i).getByRole("cell").nth(3), "Error").toHaveText("0");
  }
}
