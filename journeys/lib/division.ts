import type { Locator, Page } from "@playwright/test";
import { expect, isPhone, type Journey } from "./journey";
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

const NO_GOALS = /^No (missions yet|(goals|KPIs) in \d{4})$/;

function goalsOrEmpty(page: Page): Locator {
  return goalList(page).or(page.getByRole("main").getByText(NO_GOALS)).first();
}

function divisionOption(page: Page, name: string): Locator {
  return page.getByRole("option", { name: new RegExp(`^${escapeRe(name)}(\\s*Unread notifications)?((,\\s*|\\s*)reviews waiting)?$`, "i") });
}

export async function openGoals(j: Journey): Promise<void> {
  await j.nav("Division goals");
  await expect(goalTab(j.page, "Division goals")).toHaveAttribute("aria-selected", "true");
  await expect(j.page).toHaveURL(/\/division(\?|$)/);
  await expect(goalsOrEmpty(j.page)).toBeVisible();
}

const DIVISION_PICKER = /, (Switch division|Pindah divisi)(,|$)/;

export async function divisionPicker(j: Journey): Promise<Locator> {
  const picker = (await shellRoot(j)).getByRole("combobox", { name: DIVISION_PICKER });
  await expect(picker).toBeVisible();
  return picker;
}

async function isOnlyDivision(j: Journey, name: string): Promise<boolean> {
  const root = await shellRoot(j);
  const picker = root.getByRole("combobox", { name: DIVISION_PICKER });
  await expect(picker.or(root.getByText(name, { exact: true })).first()).toBeVisible();
  return !(await picker.isVisible());
}

export async function expectActiveDivision(j: Journey, name: string): Promise<void> {
  if (await isOnlyDivision(j, name)) return expectShellDivision(j, name);
  await (await divisionPicker(j)).click();
  const option = divisionOption(j.page, name);
  await expect(option).toHaveAttribute("aria-selected", "true");
  await j.page.keyboard.press("Escape");
  await expect(j.page.getByRole("listbox")).toBeHidden();
  await closeShellDrawer(j);
}

export async function expectShellDivision(j: Journey, name: string): Promise<void> {
  const root = await shellRoot(j);
  await expect(root.getByText(name, { exact: true }).first()).toBeVisible();
  await closeShellDrawer(j);
}

export async function switchDivision(j: Journey, name: string): Promise<void> {
  if (await isOnlyDivision(j, name)) return expectShellDivision(j, name);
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
  await openGoals(j);
  await chooseDivision(j.page, name);
  await expect(goalsOrEmpty(j.page)).toBeVisible();
}

export async function chooseDivision(page: Page, name: string): Promise<void> {
  const main = page.getByRole("main");
  const field = main.getByRole("combobox", { name: /^(Division|Divisi)$/ }).first();
  await expect(field).toBeVisible();
  if ((await field.inputValue()) !== name) {
    await field.click();
    await page.getByRole("option", { name, exact: true }).click();
  }
  await expect(field).toHaveValue(name);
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

export function goalTab(page: Page, name: string): Locator {
  return page.getByRole("main").getByRole("tablist", { name: /^(Goals|Tujuan)$/ }).getByRole("tab", { name: new RegExp(`^${name}(\\s|$)`) });
}

export async function openGoalTab(page: Page, name: string): Promise<void> {
  await goalTab(page, name).click();
  await expect(goalTab(page, name)).toHaveAttribute("aria-selected", "true");
}

export function goalList(page: Page): Locator {
  const main = page.getByRole("main");
  return main.getByRole("treegrid", { name: "Division goals" }).or(main.getByRole("list", { name: "Division goals" }));
}

export function goalRow(page: Page, objective: string): Locator {
  return goalList(page).getByRole("link", { name: `Objective: ${objective}`, exact: true });
}

export function goalKpiRow(page: Page, kpi: string): Locator {
  return goalList(page).getByRole("link", { name: `KPI: ${kpi}`, exact: true });
}

export function goalItems(page: Page): Locator {
  const list = goalList(page);
  return list.getByRole("row").or(list.getByRole("listitem"));
}

function missionName(mission: string): RegExp {
  return new RegExp(`^Mission \\d+: ${escapeRe(mission)}`);
}

export function missionRow(page: Page, mission: string): Locator {
  return goalList(page).getByRole("link", { name: missionName(mission) });
}

export async function revealGoal(page: Page, goal: Locator): Promise<void> {
  await expect(goalList(page)).toBeVisible();
  const expandAll = page.getByRole("main").getByRole("button", { name: "Expand all", exact: true });
  if (!(await goal.isVisible()) && (await expandAll.isVisible())) await expandAll.click();
  await expect(goal).toBeVisible();
}

export async function loadAllGoals(page: Page): Promise<void> {
  const main = page.getByRole("main");
  await expect(goalsOrEmpty(page)).toBeVisible();
  const more = main.getByRole("button", { name: "Load more objectives", exact: true });
  for (let round = 0; round < 20 && (await more.isVisible()); round++) {
    const before = await goalItems(page).count();
    await more.click();
    await expect.poll(() => goalItems(page).count()).toBeGreaterThan(before);
  }
  await expect(more).toBeHidden();
}

export async function chooseYear(scope: Locator, year: number | string): Promise<void> {
  const field = scope.getByRole("combobox", { name: "Year" }).first();
  if (!new RegExp(`^${year}`).test(((await field.textContent()) ?? "").trim())) {
    await field.click();
    await scope.page().getByRole("option", { name: String(year), exact: true }).click();
  }
  await expect(field).toHaveText(new RegExp(`^${year}`));
}

export async function addKpi(page: Page, objective: string): Promise<void> {
  await expectObjectiveOpen(page, objective);
  await objectivePanel(page).getByRole("link", { name: "Add KPI", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Add KPI" })).toBeVisible();
}

export async function groupGoals(page: Page, group: "Mission" | "PIC" | "No grouping"): Promise<void> {
  const main = page.getByRole("main");
  const button = main.getByRole("button", { name: /^Group by: / });
  if ((await button.getAttribute("aria-label")) !== `Group by: ${group}`) {
    await button.click();
    await page.getByRole("menuitemradio", { name: group, exact: true }).click();
  }
  await expect(button).toHaveAttribute("aria-label", `Group by: ${group}`);
}

export function sidePanel(page: Page, title?: string | RegExp): Locator {
  const panels = isPhone(page) ? page.getByRole("dialog") : page.getByRole("main").getByRole("complementary");
  const heading = page.getByRole("heading", typeof title === "string" ? { level: 2, name: title, exact: true } : { level: 2, name: title });
  return panels.filter({ has: heading }).filter({ has: page.getByRole("button", { name: "Close", exact: true }) });
}

export async function closePanel(page: Page): Promise<void> {
  const panel = sidePanel(page);
  await expect.poll(() => panel.count(), "dialog di atas panel sudah tertutup").toBeLessThan(2);
  if (await panel.isVisible()) await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(panel).toBeHidden();
}

export async function openPanelPage(page: Page, title: string, pageTitle = title): Promise<void> {
  await sidePanel(page, title).getByRole("link", { name: "Open page", exact: true }).click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: pageTitle, exact: true })).toBeVisible();
}

export async function expectPanel(page: Page, title: string | RegExp): Promise<Locator> {
  const panel = sidePanel(page, title);
  await expect(panel).toBeVisible();
  return panel;
}

export function objectivePanel(page: Page): Locator {
  return sidePanel(page);
}

export function objectiveKpi(page: Page, kpi: string): Locator {
  return objectivePanel(page)
    .getByRole("region", { name: /^KPIs/ })
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: kpi, exact: true }) });
}

export async function openObjectiveKpi(page: Page, kpi: string): Promise<Locator> {
  await objectiveKpi(page, kpi).getByRole("link", { name: kpi, exact: true }).click();
  return expectPanel(page, kpi);
}

export async function backToObjective(page: Page, objective: string): Promise<void> {
  await sidePanel(page).getByRole("button", { name: `Back to ${objective}`, exact: true }).click();
  await expectObjectiveOpen(page, objective);
}

export async function expectObjectiveOpen(page: Page, objective: string): Promise<void> {
  await expectPanel(page, objective);
}

export async function openObjective(page: Page, objective: string): Promise<void> {
  await closePanel(page);
  await revealGoal(page, goalRow(page, objective));
  await goalRow(page, objective).click();
  await expectObjectiveOpen(page, objective);
}

export async function chooseGoalAction(item: Locator, name: string, action: string): Promise<void> {
  await item.getByRole("button", { name: `Actions for ${name}`, exact: true }).click();
  await item.page().getByRole("menuitem", { name: action, exact: true }).click();
}

export async function goalActions(item: Locator, name: string): Promise<string[]> {
  const page = item.page();
  await item.getByRole("button", { name: `Actions for ${name}`, exact: true }).click();
  await expect(page.getByRole("menuitem").first()).toBeVisible();
  const labels = (await page.getByRole("menuitem").allTextContents()).map((label) => label.trim());
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  return labels;
}

export async function openMission(page: Page, mission: string): Promise<Locator> {
  await closePanel(page);
  await revealGoal(page, missionRow(page, mission).first());
  await missionRow(page, mission).first().click();
  return expectPanel(page, new RegExp(`^${escapeRe(mission)}`));
}

export async function addObjectiveDialog(page: Page, mission: string): Promise<Locator> {
  await closePanel(page);
  await revealGoal(page, missionRow(page, mission).first());
  await goalItems(page)
    .filter({ has: page.getByRole("link", { name: missionName(mission) }) })
    .first()
    .getByRole("button", { name: /^Actions for mission \d+$/ })
    .click();
  await page.getByRole("menuitem", { name: "Add objective", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add objective" });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function addObjective(page: Page, mission: string, objective: string): Promise<Locator> {
  const dialog = await addObjectiveDialog(page, mission);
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
