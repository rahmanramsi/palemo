import { expect, test } from "../lib/journey";

test("J-K6 KPIs to update: isi realisasi yang jatuh tempo", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("supervisor", { as: "PIC KPI (Supervisor)" });
  const kpi = "Laporan audit internal selesai";
  const emptied = ["Oct 2026", "Nov 2026"];
  const main = page.getByRole("main");
  const toUpdate = page.getByRole("region", { name: /^KPIs to update/ });
  const items = toUpdate.getByRole("listitem");
  const myKpis = page.getByRole("region", { name: /^My KPIs/ });
  let before = 0;
  let periodsToFill = 0;
  const filledPeriodsByKpi = new Map<string, string[]>();

  await j.step(1, `Siapkan data: "${kpi}" tanpa realisasi ${emptied.join(" dan ")}`, async () => {
    await j.nav("My work");
    await myKpis.getByRole("link", { name: kpi, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    const showAll = page.getByRole("button", { name: /^Show all periods/ });
    if (await showAll.isVisible()) await showAll.click();
    for (const period of emptied) {
      const edit = page.getByRole("button", { name: `Edit actual for ${period}` });
      if (await edit.isVisible()) {
        await edit.click();
        const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox", { name: /^Value/ }) });
        await dialog.getByRole("button", { name: "Delete actual" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Delete actual" }).click();
        await expect(dialog).toHaveCount(0);
      }
      await expect(page.getByRole("button", { name: `Record actual for ${period}` })).toBeVisible();
    }
  });

  await j.step(2, "Buka My work: bagian \"KPIs to update\"", async () => {
    await j.nav("My work");
    await expect(page.getByRole("heading", { level: 1, name: "My work" })).toBeVisible();
    const item = items.filter({ hasText: kpi });
    await expect(item).toBeVisible();
    await expect(item).toContainText(`${emptied.length} periods without actuals`);
    before = await items.count();
    await expect(toUpdate.getByRole("heading", { level: 2 })).toHaveText(new RegExp(`^KPIs to update\\s*${before}$`));
    const fillAll = toUpdate.getByRole("button", { name: /^Fill all \(\d+\)$/ });
    periodsToFill = Number((await fillAll.textContent())?.match(/\((\d+)\)/)?.[1]);
    expect(periodsToFill, "Fill all (n) menghitung periode, bukan KPI").toBeGreaterThanOrEqual(before + emptied.length - 1);
  });

  await j.step(3, "\"Fill all (n)\": isi setiap periode berurutan, simpan", async () => {
    const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox", { name: /^Value/ }) });
    await toUpdate.getByRole("button", { name: `Fill all (${periodsToFill})` }).click();
    for (let i = 1; i <= periodsToFill; i++) {
      const position = `${i} of ${periodsToFill}`;
      const subtitle = dialog.getByRole("paragraph").first();
      await expect(subtitle).toContainText(position);
      const name = ((await subtitle.textContent()) ?? "").replace(position, "").trim();
      const period = ((await dialog.getByRole("combobox", { name: /^Period/ }).textContent()) ?? "").replace("▼", "").trim();
      await dialog.getByRole("textbox", { name: /^Value/ }).fill("1");
      filledPeriodsByKpi.set(name, [...(filledPeriodsByKpi.get(name) ?? []), period]);
      await dialog.getByRole("button", { name: /^Save/ }).click();
    }
    await expect(dialog).toHaveCount(0);
    expect(filledPeriodsByKpi.get(kpi), "periode KPI diisi berurutan, tertua dulu").toEqual(emptied);
  });

  await j.step(4, "Setiap KPI yang diisi hilang dari daftar; \"Last actual\" di My KPIs menunjukkan periode terakhir", async () => {
    for (const name of filledPeriodsByKpi.keys()) await expect(items.filter({ hasText: name }), `${name} masih di "KPIs to update"`).toHaveCount(0);
    expect(await items.count()).toBeLessThan(before);
    await expect(myKpis.getByRole("listitem").filter({ hasText: kpi })).toContainText(new RegExp(`Last actual\\s*${emptied[emptied.length - 1]}`));
  });

  await j.step(5, "Muat ulang: tetap", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: "My work" })).toBeVisible();
    await expect(myKpis.getByRole("listitem").filter({ hasText: kpi })).toContainText(new RegExp(`Last actual\\s*${emptied[emptied.length - 1]}`));
    for (const name of filledPeriodsByKpi.keys()) await expect(items.filter({ hasText: name }), `${name} masih di "KPIs to update"`).toHaveCount(0);
    expect(await items.count()).toBeLessThan(before);
  });
});
