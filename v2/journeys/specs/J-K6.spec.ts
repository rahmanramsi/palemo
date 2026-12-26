import { expect, test } from "../lib/journey";
import { entryInput, openMyKpis, otherKpi, saveEntries, toFillIn } from "../lib/my-kpis";
import { shellRoot } from "../lib/shell";
import { openTasks, taskFilters } from "../lib/tasks";

test("J-K6 To fill in: isi realisasi yang jatuh tempo", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("supervisor", { as: "PIC KPI (Supervisor)" });
  const kpi = "Laporan audit internal selesai";
  const emptied = ["Oct 2026", "Nov 2026"];
  const main = page.getByRole("main");
  const inputs = toFillIn(page).getByRole("textbox", { name: /^Actual for / });
  const kpiLink = async () => (await shellRoot(j)).getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^My KPIs(,|$)/ });
  let rows = 0;

  await j.step(1, `Siapkan data: "${kpi}" tanpa realisasi ${emptied.join(" dan ")}`, async () => {
    await openMyKpis(j);
    await main.getByRole("link", { name: kpi, exact: true }).first().click();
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

  await j.step(2, "Tasks: angka di menu My KPIs, lalu buka My KPIs › \"To fill in\"", async () => {
    await openTasks(j);
    await expect(
      main.getByRole("list").filter({ has: page.getByRole("link", { name: kpi, exact: true }) }).filter({ hasNot: page.getByRole("article") }),
      "Tasks tidak memuat daftar KPI",
    ).toHaveCount(0);
    await expect(taskFilters(page).getByRole("link", { name: /to fill in/ }), "bar papan tanpa tombol KPI").toHaveCount(0);
    const link = await kpiLink();
    await expect(link).toHaveAccessibleName(/^My KPIs, \d+ waiting$/);
    const reminderCount = Number(/(\d+) waiting$/.exec((await link.getAttribute("aria-label")) ?? "")?.[1]);
    await link.click();
    await expect(page.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    for (const period of emptied) await expect(entryInput(page, kpi, period)).toBeVisible();
    rows = await inputs.count();
    await expect(toFillIn(page).getByRole("heading", { level: 2 })).toHaveText(new RegExp(`^To fill in\\s*${rows}$`));
    expect(reminderCount, "angka menu My KPIs sama dengan jumlah baris To fill in").toBe(rows);
  });

  await j.step(3, "Isi setiap baris dengan Enter, lalu simpan sekali", async () => {
    await inputs.first().focus();
    for (let i = 0; i < rows; i++) {
      await expect(inputs.nth(i)).toBeFocused();
      await page.keyboard.insertText("1");
      await page.keyboard.press("Enter");
    }
    await saveEntries(page, rows);
  });

  await j.step(4, "Tidak ada baris tersisa; KPI ada di Other KPIs", async () => {
    await expect(main.getByRole("heading", { level: 2, name: "All actuals are filled in" })).toBeVisible();
    await expect(otherKpi(page, kpi)).toBeVisible();
  });

  await j.step(5, "Muat ulang: tetap", async () => {
    await j.reload();
    await expect(page.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    await expect(otherKpi(page, kpi)).toBeVisible();
    await expect(inputs).toHaveCount(0);
  });

  await j.step(6, "Tasks: angka di menu My KPIs hilang", async () => {
    await openTasks(j);
    await expect(await kpiLink()).toHaveAccessibleName("My KPIs");
  });
});
