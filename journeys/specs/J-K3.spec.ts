import type { Locator } from "@playwright/test";
import { closePanel, expectPanel } from "../lib/division";
import { definitionOf } from "../lib/facts";
import { expect, test, openActivity, closeActivity } from "../lib/journey";
import { expectMyKpis, hasActualToFill, kpiPanel, kpiRow, noteAndEvidence, openEntry, openKpi, openMyKpis, periodFact, saveEntries } from "../lib/my-kpis";
import { expectActiveNav } from "../lib/shell";

test("J-K3 PIC mengisi realisasi KPI dan melihat riwayatnya", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff", { as: "PIC KPI (Staff)" });
  const kpi = "Tiket selesai tepat waktu";
  const valueDifferentEachRun = String(81 + (Math.floor(Date.now() / 1000) % 13));
  let period = "";

  await j.step(1, `Dari beranda buka My KPIs, temukan "${kpi}"; bila semua periodenya terisi, hapus realisasi terakhirnya`, async () => {
    await openMyKpis(j);
    await expect(kpiRow(page, kpi)).toBeVisible();
    if (!(await hasActualToFill(page, kpi))) await deleteLastActual();
  });

  await j.step(2, `Isi nilai ${valueDifferentEachRun} dan catatan di baris KPI itu, simpan`, async () => {
    const entry = await openEntry(page, kpi);
    period = entry.period;
    await entry.input.fill(valueDifferentEachRun);
    await noteAndEvidence(page, kpi, period).click();
    const note = entry.row.getByRole("textbox", { name: "Note", exact: true });
    await expectAboveSaveBar(note);
    await note.fill("JRN realisasi");
    await saveEntries(page, 1);
  });

  await j.step(3, "Buka baris KPI: rinciannya tampil di samping daftar, di ponsel menutupi layar", async () => {
    await openKpi(page, kpi);
  });

  await j.step(4, "Lihat tabel periode, Last actual, dan Activity", async () => {
    await expectSaved();
    const activity = await openActivity(page, kpiPanel(page));
    await expect(activity, "KPI detail should show an Activity history").toBeVisible();
    await expect(activity.getByText(/Actual (saved|changed)/).first()).toBeVisible();
    await closeActivity(page);
  });

  await j.step(5, "Muat ulang: nilai tetap; tutup panel, daftar My KPIs tampil dan menu Goals aktif", async () => {
    await j.reload();
    await expectPanel(page, kpi);
    await expectSaved();
    await closePanel(page);
    await expectMyKpis(page);
    await expect(kpiRow(page, kpi)).toBeVisible();
    await expectActiveNav(j, "Goals");
  });

  async function deleteLastActual() {
    const panel = await openKpi(page, kpi);
    await panel.getByRole("button", { name: /^Edit actual for / }).last().click();
    const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox", { name: /^Value/ }) });
    await dialog.getByRole("button", { name: "Delete actual" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete actual" }).click();
    await expect(page.getByRole("dialog"), "hanya panel KPI yang masih terbuka").toHaveCount(j.isMobile ? 1 : 0);
    await closePanel(page);
  }

  async function expectSaved() {
    await expect(await periodFact(kpiPanel(page), period, "Actual")).toContainText(`${valueDifferentEachRun}%`);
    await expect(definitionOf(kpiPanel(page), "Last actual")).toContainText(new RegExp(`^${period}`));
  }
});

async function expectAboveSaveBar(field: Locator) {
  const bar = field.page().locator("[data-sticky-footer]");
  await expect(async () => {
    const [fieldBox, barBox] = [await field.boundingBox(), await bar.boundingBox()];
    expect(fieldBox, "kolom catatan tampil").not.toBeNull();
    expect(fieldBox!.y, "kolom catatan di dalam layar").toBeGreaterThanOrEqual(0);
    expect(fieldBox!.y + fieldBox!.height, "kolom catatan tidak tertutup bar Save").toBeLessThanOrEqual(barBox!.y + 1);
  }).toPass({ timeout: 5_000 });
}
