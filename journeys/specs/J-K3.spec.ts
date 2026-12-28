import type { Locator } from "@playwright/test";
import { cellUnder } from "../lib/facts";
import { expect, test, openActivity, closeActivity } from "../lib/journey";
import { noteAndEvidence, openEntry, openMyKpis, saveEntries } from "../lib/my-kpis";
import { expectActiveNav } from "../lib/shell";

test("J-K3 PIC mengisi realisasi KPI dan melihat riwayatnya", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff", { as: "PIC KPI (Staff)" });
  const kpi = "Tiket selesai tepat waktu";
  const main = page.getByRole("main");
  const valueDifferentEachRun = String(81 + (Math.floor(Date.now() / 1000) % 13));
  let period = "";

  await j.step(1, `Dari beranda buka My KPIs, temukan "${kpi}"`, async () => {
    await openMyKpis(j);
    await expect(main.getByRole("link", { name: kpi, exact: true }).first()).toBeVisible();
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

  await j.step(3, "Buka nama KPI (Detail KPI)", async () => {
    await main.getByRole("link", { name: kpi, exact: true }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
  });

  await j.step(4, "Lihat tabel periode, Last actual, dan Activity", async () => {
    await expectSaved();
    await expectActiveNav(j, "My KPIs");
    await expectBackToMyKpis();
    const activity = await openActivity(page);
    await expect(activity, "KPI detail should show an Activity history").toBeVisible();
    await expect(activity.getByText(/Actual (saved|changed)/).first()).toBeVisible();
    await closeActivity(page);
  });

  await j.step(5, "Muat ulang: nilai tetap; nav tetap My KPIs", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expectSaved();
    await expectActiveNav(j, "My KPIs");
    await expectBackToMyKpis();
  });

  async function expectBackToMyKpis() {
    if (j.isMobile) {
      await expect(main.getByRole("link", { name: "My KPIs", exact: true }).filter({ visible: true })).toBeVisible();
    } else {
      await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link").first()).toHaveText("My KPIs");
    }
  }

  async function expectSaved() {
    const periods = main.getByRole("region", { name: "Periods" });
    if (!j.isMobile) {
      const table = periods.getByRole("table", { name: "Periods" });
      const row = table.getByRole("row").filter({
        has: page.getByRole("rowheader", { name: new RegExp(`^${period}\\b`) }),
      });
      await expect(await cellUnder(table, row, "Actual")).toContainText(`${valueDifferentEachRun}%`);
    } else {
      const item = periods.getByRole("list", { name: "Periods" }).getByRole("listitem").filter({ hasText: new RegExp(`^${period}`) });
      const checkIn = item.getByRole("term").filter({ hasText: /^Actual$/ }).locator("xpath=following-sibling::*[1]");
      await expect(checkIn).toHaveText(`${valueDifferentEachRun}%`);
      const more = main.getByRole("button", { name: "Show details" });
      if (await more.isVisible()) await more.click();
    }
    const lastTerm = main.getByRole("term").filter({ hasText: /^Last actual$/ });
    await expect(lastTerm).toBeVisible();
    await expect(lastTerm.locator("xpath=following-sibling::*[1]")).toContainText(new RegExp(`^${period}`));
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
