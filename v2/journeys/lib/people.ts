import type { Locator } from "@playwright/test";
import { expect, type Journey } from "./journey";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function drawer(j: Journey, label: string): Locator {
  return j.page.getByRole("dialog", { name: new RegExp(`^${escape(label)}\\b`) });
}

function search(j: Journey, label: string): Locator {
  return j.isMobile
    ? drawer(j, label).getByRole("combobox")
    : j.page.getByRole("combobox", { name: label, expanded: true }).last();
}

export function chip(scope: Locator, name: string): Locator {
  return scope.getByRole("button", { name: new RegExp(`^Remove ${escape(name)}\\b`) });
}

export async function pickPeople(j: Journey, scope: Locator, label: string, names: readonly string[]) {
  for (const name of names) {
    if (await chip(scope, name).count()) continue;
    await scope.getByRole("combobox", { name: label }).first().click();
    await search(j, label).fill(name);
    await j.page.getByRole("option", { name: new RegExp(`^${escape(name)}\\b`) }).first().click();
    await closePeople(j, label);
    await expect(chip(scope, name).first()).toBeVisible();
  }
}

export async function closePeople(j: Journey, label: string) {
  if (j.isMobile) {
    const d = drawer(j, label);
    if (await d.isVisible()) await d.getByRole("button", { name: "Done" }).click();
    await expect(d).toBeHidden();
    return;
  }
  const open = j.page.getByRole("combobox", { name: label, expanded: true });
  if (await open.count()) await open.last().press("Escape");
  await expect(j.page.getByRole("combobox", { name: label, expanded: true })).toHaveCount(0);
}

export async function dropPeople(scope: Locator, names: readonly string[]) {
  for (const name of names) {
    const c = chip(scope, name);
    if (await c.count()) await c.click();
    await expect(c).toHaveCount(0);
  }
}

export function picSummary(scope: Locator): Locator {
  return scope.getByText(/^PIC: /).first();
}
