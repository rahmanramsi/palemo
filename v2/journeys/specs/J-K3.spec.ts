import { expect, test, openActivity, closeActivity } from "../lib/journey";

test("J-K3 PIC mengisi realisasi KPI dan melihat riwayatnya", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff", { as: "PIC KPI (Staff)" });
  const kpi = "Tiket selesai tepat waktu";
  const main = page.getByRole("main");
  const myKpis = main.getByRole("region", { name: /^KPIs \d{4}$/ });
  const valueDifferentEachRun = String(81 + (Math.floor(Date.now() / 1000) % 13));
  let period = "";

  await j.step(1, `Dari beranda buka My KPIs, temukan "${kpi}"`, async () => {
    await j.nav("My KPIs");
    await expect(main.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    await expect(myKpis).toBeVisible();
    await expect(myKpis.getByRole("link", { name: kpi, exact: true })).toBeVisible();
  });

  await j.step(2, `Record actual, isi nilai ${valueDifferentEachRun} untuk periode terbuka, simpan`, async () => {
    await myKpis.getByRole("button", { name: `Record actual for ${kpi}` }).click();
    const dialog = page.getByRole("dialog", { name: "Record actual" });
    await expect(dialog).toBeVisible();
    period = (await dialog.getByRole("combobox", { name: "Period" }).innerText()).trim();
    expect(period).toMatch(/^[A-Z][a-z]{2} \d{4}$/);
    await dialog.getByRole("textbox", { name: "Value" }).fill(valueDifferentEachRun);
    await dialog.getByRole("textbox", { name: "Note" }).fill("JRN realisasi");
    await dialog.getByRole("button", { name: "Save actual" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("region", { name: "Notifications" }).getByText(new RegExp(`Actual for ${period} saved`)).first()).toBeVisible();
  });

  await j.step(3, "Buka nama KPI (Detail KPI)", async () => {
    await myKpis.getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
  });

  await j.step(4, "Lihat tabel periode, Last actual, dan Activity", async () => {
    await expectSaved();
    await expect(page.locator('a[aria-current="page"]').filter({ hasText: /^My KPIs$/, visible: true }).first()).toBeVisible();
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
    await expect(page.locator('a[aria-current="page"]').filter({ hasText: /^My KPIs$/, visible: true }).first()).toBeVisible();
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
      const row = periods.getByRole("table", { name: "Periods" }).getByRole("row").filter({
        has: page.getByRole("rowheader", { name: new RegExp(`^${period}\\b`) }),
      });
      await expect(row.getByRole("cell").nth(1)).toContainText(`${valueDifferentEachRun}%`);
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
