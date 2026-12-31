import { completedMonths } from "../lib/calendar";
import { expect, test, type Role } from "../lib/journey";
import { goalItems, goalKpiRow, groupGoals, openGoals, openPanelPage, switchDivision } from "../lib/division";
import { openKpi, openMyKpis } from "../lib/my-kpis";
import { peopleOf } from "../lib/facts";
import { dropPeople, pickPeople } from "../lib/people";
import { findMyTask, laneCard, openTasks } from "../lib/tasks";

const PREPARED_KPI = "Laporan audit internal selesai";
const PERIODS_TO_EMPTY = completedMonths().slice(-2);
const ACCOUNT_BY_PIC: Record<string, Role> = { "Dev Staff": "staff", "Dev Supervisor": "supervisor" };

const inTwoDays = () => {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return {
    typed: d.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }),
    shown: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
  };
};

test("J-V4 Menindaklanjuti KPI yang belum diisi dengan task untuk PIC-nya", async ({ j, page }) => {
  test.skip(PERIODS_TO_EMPTY.length === 0, "Belum ada bulan yang selesai di tahun ini, jadi belum ada realisasi yang jatuh tempo");
  const title = j.uid("tindak lanjut V4");
  const due = inTwoDays();
  const main = page.getByRole("main");
  let kpiName = "";
  let pic = "";

  await j.login("supervisor");

  await j.step(1, `Siapkan data: My KPIs › "${PREPARED_KPI}", hapus realisasi ${PERIODS_TO_EMPTY.join(" dan ")}`, async () => {
    await openMyKpis(j);
    await openKpi(page, PREPARED_KPI);
    await expect(page.getByRole("button", { name: /^(Edit|Record) actual for / }).first()).toBeVisible();
    const showAll = page.getByRole("button", { name: /^Show all periods/ });
    if (await showAll.isVisible()) await showAll.click();
    for (const period of PERIODS_TO_EMPTY) {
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
  });

  await j.step(2, "Goals (Switch division › Operations bila perlu) › Group by: No grouping › Filter: \"Needs actual\"", async () => {
    await switchDivision(j, "Operations");
    await openGoals(j);
    await groupGoals(page, "No grouping");
    await main.getByRole("button", { name: "Filter", exact: true }).click();
    const filters = page.getByRole("dialog", { name: "Filter KPIs" });
    await filters.getByRole("checkbox", { name: "Needs actual" }).check();
    await page.keyboard.press("Escape");
    await expect(filters).toBeHidden();
    await expect(main.getByRole("button", { name: "Filter, 1 active", exact: true })).toBeVisible();
    const rows = goalItems(page).filter({ has: page.getByRole("link", { name: /^KPI: / }) });
    await expect(rows.first()).toBeVisible();
    await expect(async () => {
      for (const row of await rows.all()) {
        expect(await row.innerText()).toMatch(/Actual (overdue|due)/);
      }
    }).toPass({ timeout: 15_000 });
    await expect(goalKpiRow(page, PREPARED_KPI)).toBeVisible();
    kpiName = PREPARED_KPI;
  });

  await j.step(3, `Buka "${PREPARED_KPI}" › Open page: PIC, realisasi yang belum diisi, dan tren`, async () => {
    await goalKpiRow(page, kpiName).click();
    await openPanelPage(page, kpiName);
    await expect(main.getByText(/^Actual (overdue|due)$/).first()).toBeVisible();
    const picValue = peopleOf(main, "PIC");
    await expect(picValue).toHaveCount(1);
    pic = ((await picValue.textContent()) ?? "").trim();
    expect(Object.keys(ACCOUNT_BY_PIC), `PIC "${pic}" harus akun yang bisa masuk`).toContain(pic);
    await expect(page.getByRole("img", { name: "Actual to date and expected value per period" })).toBeVisible();
  });

  await j.step(4, "Tasks › Create task: untuk PIC, tenggat 2 hari lagi", async () => {
    await main.getByRole("region", { name: "Tasks" }).getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(title);
    await pickPeople(j, dialog, "PIC", [pic]);
    await dropPeople(dialog, ["Dev Supervisor"].filter((n) => n !== pic));
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    await dialog.getByRole("textbox", { name: "Due date" }).fill(due.typed);
    await dialog.getByRole("textbox", { name: "Due date" }).press("Tab");
    await expect(dialog.getByRole("textbox", { name: "Due date" })).toHaveValue(due.shown);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
  });

  await j.step(5, "Muat ulang: task tercatat di KPI dengan penerima PIC dan tenggatnya, lalu buka task itu dari KPI", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpiName })).toBeVisible();
    const item = main.getByRole("region", { name: "Tasks" }).getByRole("listitem").filter({ hasText: title });
    await expect(item).toBeVisible();
    await expect(item).toContainText(pic);
    await expect(item).toContainText(`Due ${due.shown}`);
    await item.getByRole("link", { name: title }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  const picIsSupervisor = pic === "Dev Supervisor";
  if (!picIsSupervisor) {
    await j.step(6, "Supervisor keluar; PIC masuk", async () => {
      await j.account("Sign out");
      await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    });
    await j.login(ACCOUNT_BY_PIC[pic] ?? "staff", { as: `PIC KPI (${pic})` });
  }

  await j.step(7, "PIC membuka Tasks › Assigned to me, cari judul: kartu di kolom To do dengan asal KPI", async () => {
    await openTasks(j);
    const card = await findMyTask(page, title);
    await expect(laneCard(page, "To do", title)).toHaveCount(1);
    await expect(card).toContainText(new RegExp(`KPI\\s*${kpiName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    await expect(card.locator("time:visible")).toHaveText(new RegExp(`(^|Due )${due.shown}$`));
  });
});
