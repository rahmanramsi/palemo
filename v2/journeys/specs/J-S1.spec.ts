import { expect, test } from "../lib/journey";
import { chooseDue, laneCard, openTaskPage, openTasks, searchTasks, showAssignedToMe, taskSearch, tasksBoard } from "../lib/tasks";
import type { Locator, Page } from "@playwright/test";

const ORG_TIME_ZONE = "Asia/Jakarta";

test("J-S1 Melihat pekerjaan terlambat, hari ini, dan minggu ini", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const main = page.getByRole("main");
  const cards = tasksBoard(page).getByRole("article");
  const batch = `${j.uid("prioritas")} ${j.project}`;
  const today = isoToday();
  const week = currentWeek(today);
  const planned = [
    { title: `${batch} kemarin`, due: addDays(today, -1) },
    { title: `${batch} hari ini`, due: today },
    { title: `${batch} lusa`, due: addDays(today, 2) },
  ];
  const [late, now] = planned as [(typeof planned)[number], (typeof planned)[number], (typeof planned)[number]];
  const inThisWeek = planned.filter((t) => t.due >= week.monday && t.due <= week.sunday);

  async function expectCards(titles: string[]) {
    await expect(cards.filter({ hasText: batch })).toHaveCount(titles.length);
    for (const title of titles) {
      const card = laneCard(page, "To do", title);
      await expect(card).toHaveCount(1);
      await expect(card.getByText("Standalone task")).toHaveCount(0);
      await expect(card.locator("time")).toHaveAttribute("datetime", planned.find((t) => t.title === title)!.due);
    }
  }

  await j.step(1, "Beranda › Tasks: buat tiga task dengan tenggat kemarin, hari ini, dan lusa", async () => {
    await openTasks(j);
    for (const task of planned) {
      await main.getByRole("button", { name: "Create task" }).click();
      const dialog = page.getByRole("dialog", { name: "Create task" });
      await dialog.getByRole("textbox", { name: "Title" }).fill(task.title);
      await dialog.getByRole("button", { name: "Choose date" }).click();
      await pickCalendarDay(page, task.due);
      await expect(dialog.getByRole("textbox", { name: "Due date" })).toHaveValue(usDate(task.due));
      await dialog.getByRole("button", { name: "Create task" }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("dialog", { name: `Task “${task.title}” created` })).toBeVisible();
    }
  });

  await j.step(2, "Assigned to me, Due › Overdue: hanya task kemarin, berlabel terlambat", async () => {
    await showAssignedToMe(page);
    await chooseDue(page, "Overdue");
    await searchTasks(page, batch);
    await expectCards([late.title]);
    await expect(laneCard(page, "To do", late.title).getByText("Overdue by 1 day")).toBeVisible();
  });

  await j.step(3, "Due › Due today: hanya task hari ini", async () => {
    await chooseDue(page, "Due today");
    await expect(taskSearch(page)).toHaveValue(batch);
    await expectCards([now.title]);
    await expect(laneCard(page, "To do", now.title).getByText("Today")).toBeVisible();
  });

  await j.step(4, `Due › Due this week: task minggu ini (${week.monday}–${week.sunday})`, async () => {
    await chooseDue(page, "Due this week");
    await expect(taskSearch(page)).toHaveValue(batch);
    await expectCards(inThisWeek.map((t) => t.title));
  });

  await j.step(5, "Due › Overdue, buka task terlambat dari kartunya: Tasks tetap aktif", async () => {
    await chooseDue(page, "Overdue");
    await expectCards([late.title]);
    await openTaskPage(page, late.title);
    const dueFact = main.getByRole("term").filter({ hasText: /^Due date$/ }).locator("xpath=following-sibling::*[1]");
    await expect(dueFact.locator("time")).toHaveAttribute("datetime", late.due);
    await expect(dueFact.getByText("Overdue by 1 day")).toBeVisible();
    await expect(
      page.locator('a[aria-current="page"]').filter({ hasText: /^Tasks$/, visible: true }).first(),
      "Tasks stays the active nav item",
    ).toBeVisible();
  });
});

function isoToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ORG_TIME_ZONE }).format(new Date());
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function currentWeek(iso: string): { monday: string; sunday: string } {
  const daysSinceMonday = (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(iso, -daysSinceMonday);
  return { monday, sunday: addDays(monday, 6) };
}

function usDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

function calendarDayName(iso: string): RegExp {
  const d = new Date(`${iso}T00:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(d);
  return new RegExp(`^(Today, )?${fmt({ weekday: "long" })}, ${fmt({ month: "long" })} ${d.getUTCDate()}(st|nd|rd|th), ${d.getUTCFullYear()}`);
}

async function pickCalendarDay(page: Page, iso: string) {
  const day: Locator = page.getByRole("button", { name: calendarDayName(iso) });
  const monthStep = iso < isoToday() ? "Go to the Previous Month" : "Go to the Next Month";
  await expect(page.getByRole("grid").filter({ visible: true }).first()).toBeVisible();
  for (let i = 0; i < 2 && !(await day.isVisible().catch(() => false)); i++) {
    await page.getByRole("button", { name: monthStep }).click();
  }
  await day.click();
}
