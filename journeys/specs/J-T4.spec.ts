import type { Locator, Page } from "@playwright/test";
import { isoToday } from "../lib/calendar";
import { escapeRe, startInDivision } from "../lib/division";
import { expect, test } from "../lib/journey";
import { toast } from "../lib/new-work";
import { backLink, taskDetail } from "../lib/tasks";

const MONTH_SCALE_DAY_PX = 16;
const NEW_TASK_DAYS = 5;

function daysAfter(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function typed(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${month}/${day}/${year}`;
}

function shownRange(start: string, due: string): string {
  const format = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
  const parts = format.formatRangeToParts(new Date(`${start}T00:00:00Z`), new Date(`${due}T00:00:00Z`));
  return parts.map(({ type, source, value }) => (type === "literal" && source === "shared" && /[–—-]/u.test(value) ? " to " : value)).join("");
}

function group(page: Page, name: string): Locator {
  return page.getByRole("main").getByRole("region", { name, exact: true });
}

function bar(scope: Locator, title: string): Locator {
  return scope.getByRole("listitem").getByRole("link", { name: new RegExp(`^${escapeRe(title)}, `) });
}

async function expectDates(scope: Locator, title: string, start: string, due: string): Promise<void> {
  await expect(bar(scope, title)).toHaveAccessibleName(new RegExp(`, ${escapeRe(shownRange(start, due))}$`));
}

async function dateOf(detail: Locator, field: "Start date" | "Due"): Promise<string> {
  const shown = ((await detail.getByRole("button", { name: new RegExp(`^${field}: `) }).textContent()) ?? "").match(/[A-Z][a-z]{2} \d{1,2}, \d{4}/)?.[0];
  if (!shown) throw new Error(`${field} has no date`);
  return new Date(`${shown} UTC`).toISOString().slice(0, 10);
}

async function dragBar(page: Page, target: Locator, grab: "middle" | "end", days: number): Promise<void> {
  await page.getByRole("main").getByRole("button", { name: "Today", exact: true }).click();
  await page.waitForTimeout(600);
  const handle = grab === "end" ? target.locator('[data-grip="end"]') : target.locator("[data-fill]");
  const box = await handle.boundingBox();
  if (!box) throw new Error("the bar is not on screen");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + days * MONTH_SCALE_DAY_PX, y, { steps: 16 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

test("J-T4 Mengatur jadwal project di Timeline", async ({ j, page }) => {
  const project = j.uid("project T4");
  const planned = `${project} · rencana`;
  const added = `${project} · tambahan`;
  const main = page.getByRole("main");
  const today = isoToday();

  await j.login("supervisor");
  await startInDivision(j, "Operations");

  await j.step(1, "Projects › Create project JRN di Operations", async () => {
    await j.nav("Projects");
    await main.getByRole("link", { name: "Create project" }).first().click();
    await expect(main.getByRole("heading", { level: 1, name: "Create project" })).toBeVisible();
    const division = main.getByRole("combobox", { name: /^Division/ });
    if ((await division.count()) && (await division.inputValue()) !== "Operations") {
      await division.click();
      await page.getByRole("option", { name: "Operations", exact: true }).click();
    }
    await main.getByRole("textbox", { name: /^Project name/ }).fill(project);
    await main.getByRole("textbox", { name: /^End date/ }).fill(typed(daysAfter(today, 30)));
    await main.getByRole("button", { name: "Create project" }).click();
    await expect(main.getByRole("heading", { level: 1, name: project })).toBeVisible();
  });

  await j.step(2, "Create task tanpa tenggat, lalu tab Timeline: task ada di No due date", async () => {
    await main.getByRole("button", { name: "Create task" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Create task" });
    await dialog.getByRole("textbox", { name: "Title" }).fill(planned);
    await dialog.getByRole("button", { name: "Create task" }).click();
    await expect(dialog).toBeHidden();
    await main.getByRole("tablist", { name: "View" }).getByRole("tab", { name: "Timeline" }).click();
    await expect(main.getByRole("tablist", { name: "Timeline range" }).getByRole("tab", { name: "Month" })).toHaveAttribute("aria-selected", "true");
    await main.getByRole("button", { name: /^No due date ?1$/ }).click();
    await expect(main.getByRole("complementary", { name: "No due date" }).getByRole("link", { name: new RegExp(`^${escapeRe(planned)}`) })).toBeVisible();
  });

  await j.step(3, "Create task di kelompok To do: task lima hari", async () => {
    await group(page, "To do").getByRole("button", { name: "Create task, To do", exact: true }).click();
    const title = main.getByRole("textbox", { name: /^Task title, To do, / });
    await title.fill(added);
    await title.press("Enter");
    await expect(bar(group(page, "To do"), added)).toBeVisible();
    await expect(bar(group(page, "To do"), added)).toHaveAccessibleName(/ to /);
  });

  let from = "";
  let to = "";
  const readDates = async () => {
    await bar(main, added).click();
    const detail = taskDetail(page, added);
    await expect(detail).toBeVisible();
    from = await dateOf(detail, "Start date");
    to = await dateOf(detail, "Due");
    await backLink(page).click();
    await expect(bar(main, added)).toBeVisible();
  };

  await j.step(4, "Buka task dari batangnya: mulai dan tenggat berjarak lima hari", async () => {
    await readDates();
    expect(daysAfter(from, NEW_TASK_DAYS - 1)).toBe(to);
    await expectDates(main, added, from, to);
  });

  await j.step(5, "Seret batang tiga hari ke kanan: mulai dan tenggat ikut pindah", async () => {
    await dragBar(page, bar(main, added), "middle", 3);
    await expect(toast(page, `Dates ${shownRange(daysAfter(from, 3), daysAfter(to, 3))}`)).toBeVisible();
    await expectDates(main, added, daysAfter(from, 3), daysAfter(to, 3));
  });

  await j.step(6, "Undo: jadwal kembali", async () => {
    await toast(page, `Dates ${shownRange(daysAfter(from, 3), daysAfter(to, 3))}`).getByRole("button", { name: "Undo", exact: true }).click();
    await expectDates(main, added, from, to);
  });

  await j.step(7, "Seret ujung kanan dua hari: hanya tenggat yang berubah", async () => {
    await dragBar(page, bar(main, added), "end", 2);
    await expectDates(main, added, from, daysAfter(to, 2));
  });

  await j.step(8, "Group by PIC, muat ulang: kelompok dan jadwal tetap", async () => {
    await main.getByRole("tablist", { name: "Group by" }).getByRole("tab", { name: "PIC" }).click();
    await expect(bar(main, added)).toBeVisible();
    await j.reload();
    await expect(main.getByRole("tablist", { name: "Group by" }).getByRole("tab", { name: "PIC" })).toHaveAttribute("aria-selected", "true");
    await expectDates(main, added, from, daysAfter(to, 2));
  });
});
