import { expect, test } from "../lib/journey";
import { openTasks } from "../lib/tasks";

test("J-K6 KPIs to update: isi realisasi yang jatuh tempo", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("supervisor", { as: "PIC KPI (Supervisor)" });
  const kpi = "Laporan audit internal selesai";
  const emptied = ["Oct 2026", "Nov 2026"];
  const main = page.getByRole("main");
  const toUpdate = main.getByRole("region", { name: /^KPIs to update \d+$/ });
  const items = toUpdate.getByRole("listitem");
  const myKpis = main.getByRole("region", { name: /^KPIs \d{4}$/ });
  const reminder = main.getByRole("region", { name: "KPIs to update", exact: true });
  let before = 0;
  let periodsToFill = 0;
  const filledPeriodsByKpi = new Map<string, string[]>();

  await j.step(1, `Siapkan data: "${kpi}" tanpa realisasi ${emptied.join(" dan ")}`, async () => {
    await j.nav("My KPIs");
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

  await j.step(2, "Tasks: pengingat KPI membuka My KPIs › \"KPIs to update\"", async () => {
    await openTasks(j);
    await expect(
      main.getByRole("list").filter({ has: page.getByRole("link", { name: kpi, exact: true }) }).filter({ hasNot: page.getByRole("article") }),
      "Tasks tidak memuat daftar KPI",
    ).toHaveCount(0);
    const reminderCount = Number((await reminder.getByRole("link", { name: /^\d+ KPIs? to update$/ }).textContent())?.match(/^(\d+)/)?.[1]);
    const reminderFillAll = Number((await reminder.getByRole("link", { name: /^Fill all \(\d+\)$/ }).textContent())?.match(/\((\d+)\)/)?.[1]);
    await reminder.getByRole("link", { name: /^\d+ KPIs? to update$/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    const item = items.filter({ hasText: kpi });
    await expect(item).toBeVisible();
    await expect(item).toContainText(`${emptied.length} periods without actuals`);
    before = await items.count();
    await expect(toUpdate.getByRole("heading", { level: 2 })).toHaveText(new RegExp(`^KPIs to update\\s*${before}$`));
    const fillAll = toUpdate.getByRole("button", { name: /^Fill all \(\d+\)$/ });
    periodsToFill = Number((await fillAll.textContent())?.match(/\((\d+)\)/)?.[1]);
    expect(reminderCount, "jumlah di pengingat Tasks sama dengan daftar").toBe(before);
    expect(reminderFillAll, "Fill all di pengingat Tasks sama dengan di My KPIs").toBe(periodsToFill);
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
    await expect(page.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    await expect(myKpis.getByRole("listitem").filter({ hasText: kpi })).toContainText(new RegExp(`Last actual\\s*${emptied[emptied.length - 1]}`));
    for (const name of filledPeriodsByKpi.keys()) await expect(items.filter({ hasText: name }), `${name} masih di "KPIs to update"`).toHaveCount(0);
    expect(await items.count()).toBeLessThan(before);
  });

  await j.step(6, "Tasks: pengingat KPI ikut berkurang", async () => {
    const after = await items.count();
    await openTasks(j);
    if (after === 0) await expect(reminder).toHaveCount(0);
    else await expect(reminder.getByRole("link", { name: new RegExp(`^${after} KPIs? to update$`) })).toBeVisible();
  });
});
