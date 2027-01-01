import { expect, test } from "../lib/journey";
import { completedMonths } from "../lib/calendar";
import { peopleOf } from "../lib/facts";
import { dropPeople, pickPeople } from "../lib/people";
import { findMyTask, laneCard, openTaskDetail, openTasks } from "../lib/tasks";
import type { Locator } from "@playwright/test";
import { expectPanel, goalItems, openPanelPage, switchDivision, startInDivision } from "../lib/division";
import { openDivisionPerformance } from "../lib/overview";

const ZONE = "Asia/Makassar";
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PIC_ACCOUNTS = { "Dev Staff": "staff", "Dev Supervisor": "supervisor" } as const;
type Pic = keyof typeof PIC_ACCOUNTS;

function zonedToday(): number {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date()).split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function typed(utc: number): string {
  const d = new Date(utc);
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

function shown(utc: number): string {
  const d = new Date(utc);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

test("J-R2 Membuat task tindak lanjut untuk KPI yang belum diisi", async ({ j, page }) => {
  test.skip(completedMonths().length === 0, "Belum ada bulan yang selesai di tahun ini, jadi belum ada realisasi yang jatuh tempo");
  await j.login("manager");
  await startInDivision(j, "Operations");
  const main = page.getByRole("main");
  const title = `${j.uid("tindak lanjut")} ${j.project}`;
  const due = zonedToday() + 5 * DAY_MS;
  let kpi = "";
  let pic: Pic = "Dev Staff";

  await j.step(1, "Performance › Operations › Open page › KPIs needing actuals › View all: pilih KPI yang belum diisi dengan PIC", async () => {
    await openDivisionPerformance(page, "Operations");
    await main.getByRole("button", { name: /^KPIs needing actuals, \d+$/ }).click();
    await page.getByRole("menuitem", { name: "View all" }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Goals", exact: true })).toBeVisible();
    const person = page.getByRole("link", { name: /^Dev (Staff|Supervisor)$/ });
    const candidate = goalItems(page).filter({ hasText: /Actual (overdue|due)/ }).filter({ hasNotText: "JRN" }).filter({ has: person }).first();
    await expect(candidate).toBeVisible();
    const link = candidate.getByRole("link", { name: /^KPI: / });
    kpi = ((await link.textContent()) ?? "").replace(/^KPI: /, "").trim();
    await link.click();
    await expectPanel(page, kpi);
    await openPanelPage(page, kpi);
    await expect(main.getByText(/^Actual (overdue|due)$/).first()).toBeVisible();
    const picFact = peopleOf(main, "PIC");
    await expect(picFact).toHaveText(/^Dev (Staff|Supervisor)$/);
    pic = ((await picFact.textContent()) ?? "").trim() as Pic;
  });

  await j.step(2, `Tasks › Create task "${title}" untuk PIC, tenggat ${shown(due)}`, async () => {
    await tasksRegion().getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await expect(dialog).toContainText(`KPI or project`);
    await expect(dialog).toContainText(`KPI ${kpi}`);
    await dialog.getByRole("textbox", { name: /^Title/ }).fill(title);
    await pickPeople(j, dialog, "PIC", [pic]);
    await dropPeople(dialog, ["Dev Manager"]);
    await expect(dialog.getByRole("button", { name: /^Remove / })).toHaveCount(1);
    const dueField = dialog.getByRole("textbox", { name: "Due date" });
    await dueField.fill(typed(due));
    await dueField.press("Tab");
    await expect(dueField).toHaveValue(shown(due));
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await expect(followUp()).toBeVisible();
  });

  await j.step(3, "Muat ulang: task tindak lanjut tetap di KPI dengan penerima dan tenggat", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(followUp()).toContainText(pic);
    await expect(followUp()).toContainText(shown(due).replace(/, \d{4}$/, ""));
  });

  await j.step(4, "Manager keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login(PIC_ACCOUNTS[pic], { as: `PIC KPI (${pic})` });

  await j.step(5, "Divisi aktif Operations, Tasks › Assigned to me: task tindak lanjut tampil dengan asal KPI dan tenggat", async () => {
    await switchDivision(j, "Operations");
    await openTasks(j);
    const card = await findMyTask(page, title);
    await expect(laneCard(page, "Done", title)).toHaveCount(0);
    await expect(card).toContainText(kpi);
    await expect(card.getByRole("time").first()).toHaveAttribute("datetime", new Date(due).toISOString().slice(0, 10));
  });

  await j.step(6, "Buka task, lalu ikuti KPI or project › Open page kembali ke KPI itu", async () => {
    await openTaskDetail(page, title);
    const partOf = main.getByRole("term").filter({ hasText: /^KPI or project$/ }).locator("xpath=following-sibling::*[1]");
    await partOf.getByRole("link", { name: kpi, exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "KPI", exact: true });
    await expect(sheet.getByRole("heading", { level: 2, name: kpi })).toBeVisible();
    await sheet.getByRole("link", { name: "Open page", exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: kpi })).toBeVisible();
    await expect(main.getByText(/^Actual (overdue|due)$/).first()).toBeVisible();
    await expect(followUp()).toBeVisible();
  });

  function tasksRegion(): Locator {
    return main.getByRole("region", { name: "Tasks", exact: true });
  }

  function followUp(): Locator {
    return tasksRegion().getByRole("row").or(tasksRegion().getByRole("listitem")).filter({ hasText: title }).first();
  }
});
