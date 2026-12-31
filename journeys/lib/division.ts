import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";
import { closeNav, shellRoot } from "./shell";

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
  await closeNav(j.page);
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
  const picker = (await shellRoot(j)).getByRole("combobox", { name: /, (Switch division|Pindah divisi)(,|$)/ });
  await expect(picker).toBeVisible();
  return picker;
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

export async function chooseDivisionMenu(page: Page, item: RegExp): Promise<void> {
  await page.getByRole("main").getByRole("button", { name: /^(More|Lainnya)$/ }).first().click();
  await page.getByRole("menuitem", { name: item }).click();
}

export async function aboutDivision(page: Page): Promise<Locator> {
  const name = /^(About division|Tentang divisi)$/;
  const panel = page.getByRole("dialog", { name });
  if (!(await panel.isVisible().catch(() => false))) await chooseDivisionMenu(page, name);
  await expect(panel).toBeVisible();
  return panel;
}

export async function closeAboutDivision(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /^(About division|Tentang divisi)$/ })).toBeHidden();
}

export function divisionTab(page: Page, name: string): Locator {
  return page.getByRole("main").getByRole("tablist", { name: /^(Division|Divisi)$/ }).getByRole("tab", { name: new RegExp(`^${name}(\\s|$)`) });
}

export async function openDivisionTab(page: Page, name: string): Promise<void> {
  await divisionTab(page, name).click();
  await expect(divisionTab(page, name)).toHaveAttribute("aria-selected", "true");
}

export function goalList(page: Page): Locator {
  return page.getByRole("main").getByRole("region", { name: "Missions and objectives" });
}

export function goalRow(page: Page, objective: string): Locator {
  return goalList(page).getByRole("link", { name: new RegExp(`^${escapeRe(objective)} Achievement `) });
}

export function missionRow(page: Page, mission: string): Locator {
  return goalList(page).getByRole("link", { name: new RegExp(`^${escapeRe(mission)}.* Mission \\d+$`) });
}

export function goalReader(page: Page): Locator {
  return page.getByRole("main").getByRole("region", { name: "Details", exact: true }).first();
}

export async function openMission(page: Page, mission: string): Promise<Locator> {
  await missionRow(page, mission).click();
  const reader = goalReader(page);
  await expect(reader.getByRole("heading", { level: 2, name: new RegExp(`^${escapeRe(mission)}`) })).toBeVisible();
  return reader;
}

export async function expectObjectiveOpen(page: Page, objective: string): Promise<void> {
  await expect(goalReader(page).getByRole("heading", { level: 2, name: objective, exact: true })).toBeVisible();
}

export async function openObjective(page: Page, objective: string): Promise<void> {
  await goalRow(page, objective).click();
  await expectObjectiveOpen(page, objective);
}

export async function addObjective(page: Page, mission: string, objective: string): Promise<Locator> {
  const reader = await openMission(page, mission);
  await reader.getByRole("button", { name: /^Add objective to mission \d+$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Add objective" });
  await dialog.getByRole("textbox", { name: /^Objective name/ }).fill(objective);
  await dialog.getByRole("button", { name: "Add objective" }).click();
  await expect(dialog).toBeHidden();
  await expect(toast(page, "Objective added")).toBeVisible();
  await expect(goalRow(page, objective)).toBeVisible();
  return goalRow(page, objective);
}

export async function createObjective(page: Page, mission: string, objective: string): Promise<void> {
  await (await addObjective(page, mission, objective)).click();
  await expectObjectiveOpen(page, objective);
}
