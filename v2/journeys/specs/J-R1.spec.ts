import { openTaskActivity } from "../lib/detail";
import { closeActivity, expect, test } from "../lib/journey";
import { picSummary } from "../lib/people";
import { chooseDueDate, choosePic, clearDueDate } from "../lib/task-fields";
import { chooseDue, expectBoardLoaded, expectTasksPage, findMyTask, laneCard, openTasks, tasksBoard } from "../lib/tasks";
import type { Locator } from "@playwright/test";
import { switchDivision, startInDivision } from "../lib/division";
import { divisionsTable } from "../lib/overview";

const ZONE = "Asia/Makassar";
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

function parseShown(s: string): number {
  const m = s.trim().match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/);
  if (!m) throw new Error(`Tanggal tidak dikenali: "${s}"`);
  return Date.UTC(Number(m[3]), MONTHS.indexOf(m[1]!), Number(m[2]));
}

test("J-R1 Menindaklanjuti task terlambat sebuah divisi", { tag: "@mobile" }, async ({ j, page }) => {
  const main = page.getByRole("main");
  const title = `${j.uid("terlambat")} ${j.project}`;
  let pastDue = Date.UTC(2025, 11, 31);
  const newDue = zonedToday() + 7 * DAY_MS;
  let overdueBefore = 0;

  await j.login("staff");

  await j.step(1, `Staff membuat task "${title}" dengan tenggat sebelum semua task terlambat timnya`, async () => {
    await expectTasksPage(page);
    await chooseDue(page, "Overdue");
    const more = tasksBoard(page).getByRole("button", { name: "Load more" });
    while (await more.count()) {
      await more.first().click();
      await expectBoardLoaded(page);
    }
    const times = tasksBoard(page).getByRole("article").locator("time[datetime]");
    await expect(times.first()).toBeVisible();
    for (const time of await times.all()) {
      const [y, m, d] = ((await time.getAttribute("datetime")) ?? "").split("-").map(Number);
      if (y && m && d) pastDue = Math.min(pastDue, Date.UTC(y, m - 1, d) - DAY_MS);
    }
    await main.getByRole("button", { name: "Create task" }).click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: /^Title/ }).fill(title);
    const divisionChoice = dialog.getByRole("combobox", { name: /^Division/ });
    await expect(divisionChoice.or(dialog.getByText("Division", { exact: true })).first()).toBeVisible();
    if ((await divisionChoice.count()) > 0) {
      if ((await divisionChoice.inputValue()) !== "Operations") {
        await divisionChoice.click();
        await page.getByRole("combobox", { name: /^Division/, expanded: true }).last().fill("Operations");
        await page.getByRole("option", { name: "Operations", exact: true }).click();
      }
      await expect(divisionChoice).toHaveValue("Operations");
    } else {
      await expect(dialog).toContainText(/Division\s*Operations/);
    }
    await expect(dialog.getByText("Members of Operations only")).toBeVisible();
    const due = dialog.getByRole("textbox", { name: "Due date" });
    await due.fill(typed(pastDue));
    await due.press("Tab");
    await expect(due).toHaveValue(shown(pastDue));
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(page.getByRole("dialog", { name: `Task “${title}” created` })).toBeVisible();
  });

  await j.step(2, "Staff keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("manager");
  await startInDivision(j, "Operations");

  await j.step(3, "Performance › Operations: baca jumlah Overdue tasks", async () => {
    await divisionsTable(page).getByRole("link", { name: "Operations", exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Operations performance" })).toBeVisible();
    overdueBefore = Number(await overdueCount().textContent());
    expect(overdueBefore).toBeGreaterThan(0);
  });

  await j.step(4, "Buka daftar Overdue tasks: hanya tenggat lewat, terlama dulu, task JRN di atas", async () => {
    await overdueCount().click();
    await expect(main.getByRole("heading", { level: 1, name: "Overdue tasks" })).toBeVisible();
    const list = overdueList();
    await expect(list.getByRole("time").first()).toBeVisible();
    const dates = (await list.getByRole("time").allTextContents()).map(parseShown);
    for (const d of dates) expect(d, "tenggat sebelum hari ini").toBeLessThan(zonedToday());
    expect([...dates].sort((a, b) => a - b), "terlama dulu").toEqual(dates);
    const firstTitle = ((await list.getByRole(j.isMobile ? "listitem" : "rowheader").first().getByRole("link").first().textContent()) ?? "").trim();
    expect(firstTitle, "task paling terlambat").toBe(title);
  });

  await j.step(5, "Buka task paling terlambat", async () => {
    await overdueList().getByRole("link", { name: title, exact: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(dueDefinition()).toContainText(shown(pastDue));
    await expect(dueDefinition()).toContainText(/Overdue by [\d,]+ days/);
  });

  await j.step(6, `Di Detail task: PIC menjadi Dev Supervisor, tenggat ${shown(newDue)}`, async () => {
    await expect(picSummary(main)).toHaveText("PIC: Dev Staff");
    await choosePic(main, "Dev Supervisor");
    await clearDueDate(main);
    await chooseDueDate(main, new Date(newDue).toISOString().slice(0, 10));
    await expectRescheduled();
  });

  await j.step(7, "Muat ulang: tenggat dan penerima tetap; Activity mencatat perubahan oleh Dev Manager", async () => {
    await j.reload();
    await expect(main.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expectRescheduled();
    const activity = await openTaskActivity(main);
    const byManager = activity.getByRole("listitem").filter({ hasText: "Dev Manager" });
    await expect(byManager.filter({ hasText: /due date/i }).first()).toBeVisible();
    await expect(byManager.filter({ hasText: /PIC/ }).filter({ hasText: "Dev Supervisor" }).first()).toBeVisible();
    await closeActivity(page);
  });

  await j.step(8, "Kembali ke Overdue tasks: task tidak ada lagi", async () => {
    await main.getByRole("link", { name: "Overdue tasks", exact: true }).filter({ visible: true }).click();
    await expect(main.getByRole("heading", { level: 1, name: "Overdue tasks" })).toBeVisible();
    await expect(overdueList().getByRole("time").first()).toBeVisible();
    await expect(overdueList().getByRole("link", { name: title, exact: true })).toHaveCount(0);
  });

  await j.step(9, "Operations overview: jumlah Overdue tasks berkurang 1", async () => {
    if (!j.isMobile) {
      await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Operations performance", exact: true }).click();
    } else {
      await main.getByRole("link", { name: "Operations performance", exact: true }).filter({ visible: true }).click();
    }
    await expect(main.getByRole("heading", { level: 1, name: "Operations performance" })).toBeVisible();
    await expect(overdueCount()).toHaveText(String(overdueBefore - 1));
  });

  await j.step(10, "Manager keluar", async () => {
    await j.account("Sign out");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  });

  await j.login("supervisor");

  await j.step(11, "Supervisor (divisi aktif Operations) menemukan task itu di Tasks › Assigned to me dengan tenggat baru", async () => {
    await switchDivision(j, "Operations");
    await openTasks(j);
    const card = await findMyTask(page, title);
    await expect(laneCard(page, "Done", title)).toHaveCount(0);
    await expect(card.getByRole("time")).toHaveText(new RegExp(shown(newDue).replace(/, \d{4}$/, "")));
  });

  function overdueCount(): Locator {
    return main.getByRole("link", { name: /^\d+$/ }).and(page.locator('[href*="overdue-tasks"]'));
  }

  function overdueList(): Locator {
    return main.getByRole(j.isMobile ? "list" : "table", { name: /Overdue tasks/ });
  }

  function dueDefinition(): Locator {
    return main.getByRole("term").filter({ hasText: /^Due$/ }).locator("xpath=following-sibling::*[1]");
  }

  async function expectRescheduled() {
    await expect(dueDefinition()).toContainText(shown(newDue));
    await expect(dueDefinition()).not.toContainText(/Overdue/);
    await expect(picSummary(main)).toHaveText("PIC: Dev Supervisor");
  }
});
