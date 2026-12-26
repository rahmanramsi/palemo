import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";
import { navDrawer, shellRoot } from "./shell";

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function toasts(page: Page): Locator {
  return page.getByRole("region", { name: "Notifications" });
}

export function toast(page: Page, name: string): Locator {
  return toasts(page).getByRole("dialog", { name, exact: true });
}

export async function closeShellDrawer(j: Journey): Promise<void> {
  if (!j.isMobile) return;
  const drawer = navDrawer(j.page);
  await expect(async () => {
    if (await drawer.isVisible().catch(() => false)) await j.page.keyboard.press("Escape");
    await expect(drawer).toBeHidden({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

function divisionOption(page: Page, name: string): Locator {
  return page.getByRole("option", { name: new RegExp(`^${escapeRe(name)}(\\s*Unread notifications)?$`) });
}

export async function openMyDivision(j: Journey): Promise<void> {
  await j.nav("My division");
  await closeShellDrawer(j);
  await expect(j.page).toHaveURL(/\/division(\?|$)/);
}

export async function divisionPicker(j: Journey): Promise<Locator> {
  const picker = (await shellRoot(j)).getByRole("combobox", { name: "Switch division" });
  if (await picker.count()) return picker;
  await j.nav(/^(Tasks|Tugas)$/);
  await expect(j.page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible();
  const again = (await shellRoot(j)).getByRole("combobox", { name: "Switch division" });
  await expect(again).toBeVisible();
  return again;
}

export async function expectActiveDivision(j: Journey, name: string): Promise<void> {
  await (await divisionPicker(j)).click();
  const option = divisionOption(j.page, name);
  await expect(option).toHaveAttribute("aria-selected", "true");
  await j.page.keyboard.press("Escape");
  await expect(j.page.getByRole("listbox")).toBeHidden();
  await closeShellDrawer(j);
}

export async function switchDivision(j: Journey, name: string): Promise<void> {
  await (await divisionPicker(j)).click();
  const option = divisionOption(j.page, name);
  await expect(option).toBeVisible();
  if ((await option.getAttribute("aria-selected")) === "true") await j.page.keyboard.press("Escape");
  else {
    await option.click();
    await j.settle();
  }
  await expect(option).toBeHidden();
  await closeShellDrawer(j);
  await expectActiveDivision(j, name);
}

export async function openDivision(j: Journey, name: string): Promise<void> {
  const main = j.page.getByRole("main");
  const listName = /^(Divisions|Divisi)$/;
  await j.nav(listName);
  await expect(main.getByRole("heading", { level: 1, name: listName })).toBeVisible();
  await main.getByRole("searchbox", { name: /^(Search|Cari)$/ }).first().fill(name);
  await main.getByRole("table", { name: listName }).or(main.getByRole("list", { name: listName })).first().getByRole("link", { name, exact: true }).click();
  await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();
}

export async function startInDivision(j: Journey, name: string): Promise<void> {
  const home = j.page.getByRole("main").getByRole("heading", { level: 1 }).first();
  const homeTitle = ((await home.textContent()) ?? "").trim();
  await switchDivision(j, name);
  if (((await home.textContent()) ?? "").trim() === homeTitle) return;
  await j.nav(homeTitle);
  await closeShellDrawer(j);
  await expect(j.page.getByRole("main").getByRole("heading", { level: 1, name: homeTitle })).toBeVisible();
}

export async function aboutDivision(page: Page): Promise<Locator> {
  const main = page.getByRole("main");
  const name = /^(About division|Tentang divisi)$/;
  const toggle = main.getByRole("button", { name });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  const panel = main.getByRole("complementary", { name });
  await expect(panel).toBeVisible();
  return panel;
}

export function missionSection(page: Page, mission: string): Locator {
  return page.getByRole("main").getByRole("region", { name: new RegExp(`^Mission \\d+\\s*${escapeRe(mission)}`) });
}

export async function addObjective(page: Page, mission: string, objective: string): Promise<Locator> {
  const section = missionSection(page, mission);
  await section.getByRole("button", { name: /^Add objective to mission \d+$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Add objective" });
  await dialog.getByRole("textbox", { name: /^Objective name/ }).fill(objective);
  await dialog.getByRole("button", { name: "Add objective" }).click();
  await expect(dialog).toBeHidden();
  const link = section.getByRole("link", { name: objective, exact: true });
  await expect(link).toBeVisible();
  return link;
}

export async function createObjective(page: Page, mission: string, objective: string): Promise<void> {
  await (await addObjective(page, mission, objective)).click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: objective })).toBeVisible();
}
