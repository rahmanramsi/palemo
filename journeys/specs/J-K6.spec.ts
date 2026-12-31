import { completedMonths } from "../lib/calendar";
import { closePanel, goalTab } from "../lib/division";
import { expect, openSpacePanel, test } from "../lib/journey";
import { entryInput, expectMyKpis, openKpi, openMyKpis, otherKpi, saveEntries, toFillIn } from "../lib/my-kpis";
import { closeNav } from "../lib/shell";
import { openTasks, taskFilters } from "../lib/tasks";

test("J-K6 To fill in: isi realisasi yang jatuh tempo", { tag: "@mobile" }, async ({ j, page }) => {
  test.skip(completedMonths().length === 0, "Belum ada bulan yang selesai di tahun ini, jadi belum ada realisasi yang jatuh tempo");
  await j.login("supervisor", { as: "PIC KPI (Supervisor)" });
  const kpi = "Laporan audit internal selesai";
  const emptied = completedMonths().slice(-2);
  const main = page.getByRole("main");
  const inputs = toFillIn(page).getByRole("textbox", { name: /^Actual for / });
  const goalsLink = async () => (await openSpacePanel(page, "Strategy")).getByRole("link", { name: /^Goals(,|$)/ });
  let rows = 0;

  await j.step(1, `Siapkan data: "${kpi}" tanpa realisasi ${emptied.join(" dan ")}`, async () => {
    await openMyKpis(j);
    await openKpi(page, kpi);
    await expect(page.getByRole("button", { name: /^(Edit|Record) actual for / }).first()).toBeVisible();
    const showAll = page.getByRole("button", { name: /^Show all periods/ });
    if (await showAll.isVisible()) await showAll.click();
    for (const period of emptied) {
      const edit = page.getByRole("button", { name: `Edit actual for ${period}` });
      const record = page.getByRole("button", { name: `Record actual for ${period}` });
      await expect(edit.or(record)).toBeVisible();
      if (await edit.isVisible()) {
        await edit.click();
        const dialog = page.getByRole("dialog").filter({ has: page.getByRole("textbox", { name: /^Value/ }) });
        await dialog.getByRole("button", { name: "Delete actual" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Delete actual" }).click();
        await expect(dialog).toHaveCount(0);
      }
      await expect(record).toBeVisible();
    }
    await closePanel(page);
  });

  await j.step(2, "Tasks, lalu Strategy: angka di menu Goals dan di tab My KPIs; buka My KPIs › \"To fill in\"", async () => {
    await openTasks(j);
    await expect(
      main.getByRole("list").filter({ has: page.getByRole("link", { name: kpi, exact: true }) }).filter({ hasNot: page.getByRole("article") }),
      "Tasks tidak memuat daftar KPI",
    ).toHaveCount(0);
    await expect(taskFilters(page).getByRole("link", { name: /to fill in/ }), "bar papan tanpa tombol KPI").toHaveCount(0);
    const link = await goalsLink();
    await expect(link).toHaveAccessibleName(/^Goals, \d+ waiting$/);
    const reminderCount = Number(/(\d+) waiting$/.exec((await link.getAttribute("aria-label")) ?? "")?.[1]);
    await closeNav(page);
    await openMyKpis(j);
    for (const period of emptied) await expect(entryInput(page, kpi, period)).toBeVisible();
    rows = await inputs.count();
    await expect(toFillIn(page).getByRole("heading", { level: 2 })).toHaveText(new RegExp(`^To fill in\\s*${rows}$`));
    expect(reminderCount, "angka menu Goals sama dengan jumlah baris To fill in").toBe(rows);
    await expect(goalTab(page, "My KPIs")).toHaveText(new RegExp(`${rows}`));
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
    await expectMyKpis(page);
    await expect(otherKpi(page, kpi)).toBeVisible();
    await expect(inputs).toHaveCount(0);
  });

  await j.step(6, "Strategy: angka di menu Goals hilang", async () => {
    await openTasks(j);
    await expect(await goalsLink()).toHaveAccessibleName("Goals");
    await closeNav(page);
  });
});
