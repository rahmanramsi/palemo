import type { Locator, Page } from "@playwright/test";
import { expect } from "./journey";

const ORG_TIME_ZONE = "Asia/Jakarta";

export function isoToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ORG_TIME_ZONE }).format(new Date());
}

export function momentText(dateAndTime: string): string {
  const [, date, year, time] = /^(.+), (\d{4}), (.+)$/.exec(dateAndTime) ?? [];
  if (!date || !year || !time) throw new Error(`Not a date and time: "${dateAndTime}"`);
  const today = new Date(`${isoToday()}T00:00:00Z`);
  const shownToday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" }).format(today);
  if (`${date}, ${year}` === shownToday) return `Today ${time}`;
  return year === String(today.getUTCFullYear()) ? `${date} ${time}` : `${date}, ${year} ${time}`;
}

function calendarDayName(iso: string): RegExp {
  const d = new Date(`${iso}T00:00:00Z`);
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(d);
  return new RegExp(`^(Today, )?${fmt({ weekday: "long" })}, ${fmt({ month: "long" })} ${d.getUTCDate()}(st|nd|rd|th), ${d.getUTCFullYear()}`);
}

export async function pickCalendarDay(page: Page, iso: string): Promise<void> {
  const day: Locator = page.getByRole("button", { name: calendarDayName(iso) });
  const monthStep = iso < isoToday() ? "Go to the Previous Month" : "Go to the Next Month";
  await expect(page.getByRole("grid").filter({ visible: true }).first()).toBeVisible();
  for (let i = 0; i < 2 && !(await day.isVisible().catch(() => false)); i++) {
    await page.getByRole("button", { name: monthStep }).click();
  }
  await day.click();
}
