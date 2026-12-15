import { expect, test } from "../lib/journey";
import type { Locator, Page } from "@playwright/test";

const ORG_TIME_ZONE = "Asia/Jakarta";

test("J-S1 Melihat pekerjaan terlambat, hari ini, dan minggu ini", { tag: "@mobile" }, async ({ j, page }) => {
  await j.login("staff");
  const main = page.getByRole("main");
  const tasks = main.getByRole("region", { name: "Tasks", exact: true });
  const cards = tasks.getByRole("article");
  const due = main.getByRole("combobox", { name: "Due" });
  const search = main.getByRole("searchbox", { name: "Search" });
  const batch = `${j.uid("prioritas")} ${j.project}`;
  const today = isoToday();
  const week = currentWeek(today);
  const planned = [
    { title: `${batch} kemarin`, due: addDays(today, -1) },
    { title: `${batch} hari ini`, due: today },
    { title: `${batch} lusa`, due: addDays(today, 2) },
  ];
  const [late, now, later] = planned as [(typeof planned)[number], (typeof planned)[number], (typeof planned)[number]];
  const inThisWeek = planned.filter((t) => t.due >= week.monday && t.due <= week.sunday);

  async function showDue(option: string) {
    await due.click();
    await page.getByRole("option", { name: option, exact: true }).click();
    await expect(due).toHaveText(new RegExp(option));
  }

  async function expectCardTitlesInOrder(titles: string[]) {
    await expect(cards.filter({ hasText: batch })).toHaveCount(titles.length);
    await expect(cards.filter({ hasText: batch }).getByRole("heading", { level: 2 })).toHaveText(titles);
    for (const title of titles) {
      const card = cards.filter({ hasText: title });
      await expect(card.getByText("Standalone task")).toHaveCount(0);
      await expect(card.locator("time")).toHaveAttribute("datetime", planned.find((t) => t.title === title)!.due);
    }
  }

  await j.step(1, "Buat tiga task: tenggat kemarin, hari ini, dan lusa", async () => {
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

  await j.step(2, "Due › Overdue: hanya task kemarin, berlabel terlambat", async () => {
    await showDue("Overdue");
    await search.fill(batch);
    await expectCardTitlesInOrder([late.title]);
    await expect(cards.filter({ hasText: late.title }).getByText("Overdue by 1 day")).toBeVisible();
  });

  await j.step(3, "Due › Today: hanya task hari ini", async () => {
    await showDue("Today");
    await expect(search).toHaveValue(batch);
    await expectCardTitlesInOrder([now.title]);
  });

  await j.step(4, `Due › This week: task minggu ini (${week.monday}–${week.sunday}), tenggat terlama dulu`, async () => {
    await showDue("This week");
    await expect(search).toHaveValue(batch);
    await expectCardTitlesInOrder(inThisWeek.map((t) => t.title));
  });

  await j.step(5, "Buka task terlambat dari kartunya", async () => {
    await showDue("Overdue");
    await cards.filter({ hasText: late.title }).getByRole("link", { name: late.title }).click();
    await expect(main.getByRole("heading", { level: 1, name: late.title })).toBeVisible();
    const dueFact = main.getByRole("term").filter({ hasText: /^Due date$/ }).locator("xpath=following-sibling::*[1]");
    await expect(dueFact.locator("time")).toHaveAttribute("datetime", late.due);
    await expect(dueFact.getByText("Overdue by 1 day")).toBeVisible();
    await expect(
      page.locator('a[aria-current="page"]').filter({ hasText: /^My work$/, visible: true }).first(),
      "My work stays the active nav item",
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
