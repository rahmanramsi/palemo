import type { Locator, Page } from "@playwright/test";
import { pickCalendarDay } from "./calendar";
import { escapeRe } from "./division";
import { expect } from "./journey";

export function picControl(scope: Locator): Locator {
  return scope.getByRole("button", { name: /^(PIC: |No PIC$)/ });
}

export function dueDateControl(scope: Locator): Locator {
  return scope.getByRole("button", { name: /^Due: / });
}

async function openField(page: Page, control: Locator, title: string): Promise<Locator> {
  await expect(control).not.toHaveAttribute("aria-disabled", "true");
  await control.click();
  const popup = page.getByRole("dialog", { name: title, exact: true });
  await expect(popup).toBeVisible();
  return popup;
}

export async function choosePic(scope: Locator, name: string): Promise<void> {
  const control = picControl(scope);
  const list = await openField(scope.page(), control, "PIC");
  await list.getByRole("combobox", { name: "PIC", exact: true }).fill(name);
  await list.getByRole("option", { name: new RegExp(`^${escapeRe(name)}\\b`) }).first().click();
  await expect(list).toBeHidden();
  await expect(control).toHaveAccessibleName(new RegExp(`^PIC: ${escapeRe(name)}`));
}

export async function clearDueDate(scope: Locator): Promise<void> {
  const control = dueDateControl(scope);
  const calendar = await openField(scope.page(), control, "Due");
  await calendar.getByRole("button", { name: "Clear date", exact: true }).click();
  await expect(calendar).toBeHidden();
  await expect(control).toHaveAccessibleName(/^Due:\s*None$/);
}

export async function chooseDueDate(scope: Locator, iso: string): Promise<void> {
  const control = dueDateControl(scope);
  const calendar = await openField(scope.page(), control, "Due");
  await pickCalendarDay(scope.page(), iso);
  await expect(calendar).toBeHidden();
  await expect(control.locator("time")).toHaveAttribute("datetime", iso);
}
