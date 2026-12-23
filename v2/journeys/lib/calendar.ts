import type { Locator, Page } from "@playwright/test";
import { expect } from "./journey";

const ORG_TIME_ZONE = "Asia/Jakarta";

export function isoToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ORG_TIME_ZONE }).format(new Date());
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
