import { expect, test, type Journey } from "../lib/journey";
import { closeShellDrawer, divisionPicker, expectActiveDivision, switchDivision } from "../lib/division";
import { kpiRow } from "../lib/my-kpis";
import { openInbox } from "../lib/shell";
import { chooseView, openTasks, tasksBoard } from "../lib/tasks";

const HOME = "Operations";
const OTHER = "Finance";
const HOME_KEY = /\bOPE-\d+/;
const HOME_KPI = "Laporan audit internal selesai";

test("J-N4 Berpindah divisi aktif lewat pemilih divisi di bilah samping", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("supervisor");
  const main = page.getByRole("main");

  async function expectWork(inHome: boolean) {
    await openTasks(j);
    await chooseView(page, "All tasks");
    const homeCards = tasksBoard(page).getByRole("article").filter({ hasText: HOME_KEY });
    if (inHome) await expect(homeCards.first()).toBeVisible();
    else await expect(homeCards).toHaveCount(0);
    await j.nav("My KPIs");
    await expect(main.getByRole("heading", { level: 1, name: "My KPIs" })).toBeVisible();
    const kpi = kpiRow(page, HOME_KPI);
    if (inHome) await expect(kpi).toBeVisible();
    else await expect(kpi).toHaveCount(0);
    const inbox = await openInbox(j);
    const homeRows = inbox.getByRole("link", { name: HOME_KEY });
    if (inHome) await expect(homeRows.first()).toBeVisible();
    else await expect(homeRows).toHaveCount(0);
  }

  await j.step(1, "Pemilih divisi di bilah samping: Operations aktif, Finance tersedia", async () => {
    await expectActiveDivision(j, HOME);
    const picker = await divisionPicker(j);
    await picker.click();
    await expect(page.getByRole("option", { name: OTHER, exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
    await closeShellDrawer(j);
    await expectWork(true);
  });

  let failure: unknown;
  try {
    await j.step(2, "Pilih Finance: Tasks, My KPIs, dan Notifications hanya berisi Finance", async () => {
      await switchDivision(j, OTHER);
      await expectWork(false);
    });

    await j.step(3, "Muat ulang: Finance tetap aktif", async () => {
      await j.reload();
      await expectActiveDivision(j, OTHER);
      await openTasks(j);
      await expect(tasksBoard(page).getByRole("article").filter({ hasText: HOME_KEY })).toHaveCount(0);
    });

    await j.step(4, "Pilih Operations lagi: isi Operations kembali", async () => {
      await switchDivision(j, HOME);
      await expectWork(true);
    });
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    await restoreHome(j, failure);
  }
});

async function restoreHome(j: Journey, failure: unknown) {
  try {
    if (await j.page.getByRole("listbox").isVisible().catch(() => false)) await j.page.keyboard.press("Escape");
    await switchDivision(j, HOME);
  } catch (error) {
    if (!failure) throw new Error(`J-N4 could not restore the active division to ${HOME}`, { cause: error });
    console.error(`J-N4 could not restore the active division to ${HOME}: ${String(error)}`);
  }
}
