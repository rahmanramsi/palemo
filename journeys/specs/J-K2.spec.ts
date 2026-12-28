import ExcelJS from "exceljs";
import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../lib/journey";
import { openDivision, startInDivision } from "../lib/division";
import { createDivisionWithSupervisor } from "../lib/manager-divisions";
import { openDetailInfo } from "../lib/detail";
import { picSummary } from "../lib/people";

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

const DETAIL_HEADER_ROW = 3;

function columnFinder(sheet: ExcelJS.Worksheet, file: string) {
  const header = (sheet.getRow(DETAIL_HEADER_ROW).values as unknown[]).map((v) => String(v ?? ""));
  return (name: string) => {
    const i = header.indexOf(name);
    expect(i, `${file}: kolom "${name}"`).toBeGreaterThan(0);
    return i;
  };
}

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
  const col = columnFinder(detail, "template");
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

async function readExport(path: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path);
  const objectives: string[] = [];
  let inObjectives = false;
  wb.getWorksheet("Visi Misi Objective")!.eachRow((row) => {
    const a = String(row.getCell(1).value ?? "");
    if (a === "Objective") inObjectives = true;
    else if (inObjectives && a) objectives.push(a.replace(/^\d+\.\s*/, ""));
  });
  const kpis: { objective: string; name: string; target: number; pic: string; frequency: string }[] = [];
  const detail = wb.getWorksheet("KPI Detail")!;
  const col = columnFinder(detail, "ekspor");
  detail.eachRow((row, n) => {
    if (n <= DETAIL_HEADER_ROW || !row.getCell(col("KPI")).value) return;
    kpis.push({
      objective: String(row.getCell(col("Objective")).value).replace(/^\d+\.\s*/, ""),
      name: String(row.getCell(col("KPI")).value),
      target: Number(row.getCell(col("Target Numerik")).value),
      pic: String(row.getCell(col("PIC")).value ?? ""),
      frequency: String(row.getCell(col("Frekuensi")).value ?? ""),
    });
  });
  return { objectives, kpis };
}

test("J-K2 Mengimpor objective dan KPI divisi dari Excel", async ({ j, page }) => {
  const division = `${j.uid("impor")} ${j.project}`;
  const main = page.getByRole("main");
  const workDir = test.info().outputPath("xlsx");
  const filled = `${workDir}/KPI ${YEAR} JRN.xlsx`;
  let bdObjectivesBefore = "";

  await j.login("admin");

  await j.step(1, `Admin membuat divisi "${division}" dengan supervisor Dev Supervisor lewat Anggota`, async () => {
    await createDivisionWithSupervisor(j, division, PIC_NAME);
    await j.account("Keluar");
  });

  await j.login("manager");
  await startInDivision(j, "Operations");

  await j.step(2, `Catat jumlah objective Business Development ${YEAR} (baca saja)`, async () => {
    await openDivision(j, "Business Development");
    await chooseYear(main, page, YEAR);
    bdObjectivesBefore = await objectivesCount(main, YEAR);
  });

  await j.step(3, `Organization › Divisions › ${division} › Import from Excel, Year ${YEAR}`, async () => {
    await openDivision(j, division);
    await divisionActions(main).click();
    await page.getByRole("menuitem", { name: "Import from Excel" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Import objectives" })).toBeVisible();
    await chooseYear(main.getByRole("region", { name: "File" }), page, YEAR);
  });

  await j.step(4, "Download template, isi 1 misi, 2 objective, 3 KPI", async () => {
    const download = page.waitForEvent("download", { timeout: 60_000 });
    await main.getByRole("button", { name: "Download template" }).click();
    const template = await download;
    expect(template.suggestedFilename()).toBe(`Template impor KPI ${division}.xlsx`);
    const templatePath = `${workDir}/${template.suggestedFilename()}`;
    await template.saveAs(templatePath);
    await fillTemplate(templatePath, filled);
  });

  await j.step(5, "Unggah file: pratinjau 3 KPI New, 0 Error", async () => {
    await upload(page, main, filled);
    const preview = main.getByRole("region", { name: "Preview" });
    await expect(preview.getByText(`Division in file ${division}`)).toBeVisible();
    await expectSummary(preview, { Mission: [1, 0, 0, 0], Objective: [2, 0, 0, 0], KPI: [3, 0, 0, 0] });
    await expect(main.getByRole("button", { name: `Import into ${YEAR}` })).toBeEnabled();
  });

  await j.step(6, `Konfirmasi "Import into ${YEAR}": ringkasan New 6 · Updated 0`, async () => {
    await main.getByRole("button", { name: `Import into ${YEAR}` }).click();
    const notice = page.getByRole("region", { name: "Notifications" });
    await expect(notice.getByText("Import complete")).toBeVisible({ timeout: 20_000 });
    await expect(notice.getByText("New 6 · Updated 0")).toBeVisible();
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
  });

  await j.step(7, "Muat ulang: objective dan KPI tampil dengan target, frekuensi, dan PIC dari file", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: division })).toBeVisible();
    await chooseYear(main, page, YEAR);
    await expect(main.getByRole("heading", { level: 3, name: /^Mission 1\s*JRN layanan cepat/ })).toBeVisible();
    for (const name of OBJECTIVES) await expect(main.getByRole("link", { name, exact: true })).toBeVisible();
    await main.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "KPIs" }).click();
    await chooseYear(main, page, YEAR);
    for (const k of KPIS) {
      await main.getByRole("table", { name: `KPIs ${YEAR}` }).getByRole("link", { name: k.name, exact: true }).click();
      await expect(main.getByRole("heading", { level: 1, name: k.name })).toBeVisible();
      await expect(definition(main, "Target")).toHaveText(k.shownTarget);
      await expect(picSummary(definition(main, "Person in charge"))).toHaveText(`PIC: ${PIC_NAME}`);
      await openDetailInfo(main);
      await expect(definition(main, "Frequency")).toHaveText(k.shownFrequency);
      await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: division, exact: true }).click();
      await main.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "KPIs" }).click();
      await chooseYear(main, page, YEAR);
    }
  });

  await j.step(8, "Unggah ulang file yang sama: semua Unchanged, impor nonaktif", async () => {
    await main.getByRole("navigation", { name: "Division" }).getByRole("link", { name: "Objectives" }).click();
    await divisionActions(main).click();
    await page.getByRole("menuitem", { name: "Import from Excel" }).click();
    await chooseYear(main.getByRole("region", { name: "File" }), page, YEAR);
    await upload(page, main, filled);
    const preview = main.getByRole("region", { name: "Preview" });
    await expectSummary(preview, { Mission: [0, 0, 1, 0], Objective: [0, 0, 2, 0], KPI: [0, 0, 3, 0] });
    const importButton = main.getByRole("button", { name: `Import into ${YEAR}` });
    await importButton.scrollIntoViewIfNeeded();
    await expect(importButton).toBeDisabled();
    await expect(main.getByText("No changes to import")).toBeVisible();
  });

  await j.step(9, `Export Excel ${YEAR}: berisi objective dan KPI yang sama`, async () => {
    const download = page.waitForEvent("download", { timeout: 60_000 });
    await main.getByRole("button", { name: `Export Excel ${YEAR}` }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(`KPI ${division} ${YEAR}.xlsx`);
    const exported = await readExport((await file.path())!);
    expect(exported.objectives).toEqual(OBJECTIVES);
    expect(exported.kpis).toEqual(
      KPIS.map((k) => ({ objective: OBJECTIVES[k.objective], name: k.name, target: k.target, pic: PIC_NAME, frequency: k.frequency })),
    );
  });

  await j.step(10, `Business Development ${YEAR} tidak berubah`, async () => {
    await openDivision(j, "Business Development");
    await chooseYear(main, page, YEAR);
    expect(await objectivesCount(main, YEAR)).toBe(bdObjectivesBefore);
  });
});

async function chooseYear(scope: Locator, page: Page, year: number) {
  const select = scope.getByRole("combobox", { name: "Year" }).first();
  if (!new RegExp(`^${year}`).test(((await select.textContent()) ?? "").trim())) {
    await select.click();
    await page.getByRole("option", { name: String(year), exact: true }).click();
  }
  await expect(select).toHaveText(new RegExp(`^${year}`));
}

async function objectivesCount(main: Locator, year: number): Promise<string> {
  await expect(main.getByRole("heading", { level: 2, name: `Objectives ${year}` })).toBeVisible();
  const tab = main.getByRole("navigation", { name: "Division" }).getByRole("link", { name: /^Objectives/ });
  await expect(tab).toHaveText(/^Objectives\s*\d+$/);
  return ((await tab.textContent()) ?? "").replace(/^Objectives\s*/, "");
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

function divisionActions(main: Locator): Locator {
  return main.getByRole("button", { name: "More", exact: true });
}
