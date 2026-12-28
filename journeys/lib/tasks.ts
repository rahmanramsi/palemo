import type { Locator, Page } from "@playwright/test";
import { setStatusInDetail } from "./detail";
import { expect, type Journey } from "./journey";

export const BOARD_LANES = ["Backlog", "To do", "In progress", "In review", "Blocked", "Done"] as const;
export const OPEN_LANES = ["Backlog", "To do", "In progress", "In review", "Blocked"] as const;
export const TASK_VIEWS = { "All tasks": null, "Assigned to me": "assigned", Followed: "followed" } as const;
export type TaskView = keyof typeof TASK_VIEWS;

export function tasksBoard(page: Page): Locator {
  return page.getByRole("main").getByRole("list", { name: "Tasks", exact: true });
}

export function taskFilters(page: Page): Locator {
  return page.getByRole("main").getByRole("search", { name: "Filter tasks" });
}

export function taskSearch(page: Page): Locator {
  return taskFilters(page).getByRole("searchbox", { name: "Search" });
}

export function viewPicker(page: Page): Locator {
  return taskFilters(page).getByRole("button", { name: /^View: / });
}

export function filterButton(page: Page): Locator {
  return taskFilters(page).getByRole("button", { name: /^Filter(, \d+ active)?$/ });
}

export function filterPanel(page: Page): Locator {
  return page.getByRole("dialog", { name: "Filter tasks" });
}

export function filterChip(page: Page, text: string | RegExp): Locator {
  const name = typeof text === "string" ? `Remove filter ${text}` : new RegExp(`^Remove filter ${text.source}`);
  return page.getByRole("main").getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
}

export function filterChips(page: Page): Locator {
  return page.getByRole("main").getByRole("button", { name: /^Remove filter / });
}

export function taskDue(page: Page): Locator {
  return filterPanel(page).getByRole("combobox", { name: "Due" });
}

export function lane(page: Page, status: string): Locator {
  return tasksBoard(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: new RegExp(`^${status}( \\d+\\+?)?$`) }) });
}

export function laneCards(page: Page, status: string): Locator {
  return lane(page, status).getByRole("article");
}

export function laneCard(page: Page, status: string, title: string): Locator {
  return laneCards(page, status).filter({ has: page.getByRole("link", { name: title, exact: true }) });
}

export function boardCard(page: Page, title: string): Locator {
  return tasksBoard(page).getByRole("article").filter({ has: page.getByRole("link", { name: title, exact: true }) });
}

export async function expectTasksPage(page: Page): Promise<void> {
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  await expect(tasksBoard(page)).toBeVisible();
}

export async function openTasks(j: Journey): Promise<void> {
  await j.nav("Tasks");
  await expectTasksPage(j.page);
}

const SEARCH_LIMIT_WINDOW_MS = 65_000;

export async function expectBoardLoaded(page: Page): Promise<void> {
  const headings = tasksBoard(page).getByRole("heading", { level: 3 });
  await expect(headings.first()).toBeVisible();
  for (const heading of await headings.all()) await expect(heading).toHaveText(/\d+\+?$/, { timeout: SEARCH_LIMIT_WINDOW_MS });
}

async function openTaskSearch(page: Page): Promise<void> {
  const open = taskFilters(page).getByRole("button", { name: "Search", exact: true });
  await expect(taskSearch(page).or(open).first()).toBeVisible();
  if (await open.isVisible()) await open.click();
}

async function closeTaskSearch(page: Page): Promise<void> {
  const close = taskFilters(page).getByRole("button", { name: "Close search" });
  await expect(viewPicker(page).or(close).first()).toBeVisible();
  if (!(await close.isVisible())) return;
  await close.click();
  await expect(viewPicker(page)).toBeVisible();
}

export async function searchTasks(page: Page, text: string): Promise<void> {
  await openTaskSearch(page);
  await taskSearch(page).fill(text);
  await expect.poll(() => [text, JSON.stringify(text)].includes(new URL(page.url()).searchParams.get("q") ?? "")).toBe(true);
  await expectBoardLoaded(page);
}

export async function openFilterPanel(page: Page): Promise<Locator> {
  const panel = filterPanel(page);
  if (!(await panel.isVisible().catch(() => false))) {
    if (await filterButton(page).isVisible()) await filterButton(page).click();
    else await (await openBoardMenu(page)).getByRole("menuitem", { name: /^Filter( \d+)?$/ }).click();
  }
  await expect(panel).toBeVisible();
  return panel;
}

export async function closeFilterPanel(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(filterPanel(page)).toBeHidden();
}

export async function chooseFilter(page: Page, field: string, option: string): Promise<void> {
  const panel = await openFilterPanel(page);
  await panel.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(panel.getByRole("combobox", { name: field })).toHaveText(new RegExp(option));
  await closeFilterPanel(page);
  await expectBoardLoaded(page);
}

export async function chooseDue(page: Page, option: string): Promise<void> {
  await chooseFilter(page, "Due", option);
  if (option === "Any due date") await expect(filterChip(page, /Due: /)).toHaveCount(0);
  else await expect(filterChip(page, `Due: ${option}`)).toBeVisible();
}

export async function expectDue(page: Page, option: string): Promise<void> {
  await openFilterPanel(page);
  await expect(taskDue(page)).toHaveText(new RegExp(option));
  await closeFilterPanel(page);
}

export async function chooseView(page: Page, view: TaskView): Promise<void> {
  await closeTaskSearch(page);
  await viewPicker(page).click();
  await page.getByRole("menu", { name: /^View: / }).getByRole("menuitemradio", { name: view, exact: true }).click();
  await expectView(page, view);
}

export async function expectView(page: Page, view: TaskView): Promise<void> {
  await expect(viewPicker(page)).toHaveAccessibleName(`View: ${view}`);
  const param = TASK_VIEWS[view];
  await expect.poll(() => new URL(page.url()).searchParams.get("view")).toBe(param);
  await expectBoardLoaded(page);
}

export async function openWorkView(j: Journey, view: TaskView): Promise<void> {
  await j.nav(view);
  await expectTasksPage(j.page);
  await expectView(j.page, view);
}

export async function showAssignedToMe(page: Page): Promise<void> {
  await closeTaskSearch(page);
  if ((await viewPicker(page).getAttribute("aria-label")) === "View: Assigned to me") return expectView(page, "Assigned to me");
  await chooseView(page, "Assigned to me");
}

export async function openBoardMenu(page: Page): Promise<Locator> {
  await page.getByRole("main").getByRole("button", { name: "More", exact: true }).click();
  const menu = page.getByRole("menu", { name: "More" });
  await expect(menu).toBeVisible();
  return menu;
}

export async function chooseBoardMenu(page: Page, item: "Archive" | "Labels" | "Recurring"): Promise<void> {
  const menu = await openBoardMenu(page);
  await menu.getByRole("menuitem", { name: item, exact: true }).click();
  await expect(menu).toBeHidden();
}

export async function setShowRejected(page: Page, on: boolean): Promise<void> {
  const menu = await openBoardMenu(page);
  const item = menu.getByRole("menuitemcheckbox", { name: "Show Rejected", exact: true });
  if ((await item.getAttribute("aria-checked")) !== String(on)) await item.click();
  await expect(item).toHaveAttribute("aria-checked", String(on));
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  if (on) await expect(lane(page, "Rejected")).toBeVisible();
  else await expect(lane(page, "Rejected")).toHaveCount(0);
  await expectBoardLoaded(page);
}

export async function showRejected(page: Page): Promise<void> {
  await setShowRejected(page, true);
}

export async function findMyTask(page: Page, title: string): Promise<Locator> {
  await showAssignedToMe(page);
  await searchTasks(page, title);
  const card = boardCard(page, title);
  await expect(card).toHaveCount(1);
  return card;
}

export async function expectNotOpen(page: Page, title: string): Promise<void> {
  for (const status of OPEN_LANES) await expect(laneCard(page, status, title)).toHaveCount(0);
}

export function taskDetail(page: Page, title: string): Locator {
  return page.getByRole("main").filter({ has: page.getByRole("heading", { level: 1, name: title, exact: true }) });
}

export function backLink(page: Page): Locator {
  return page.getByRole("main").locator('[data-slot="detail-breadcrumb"]');
}

export async function openTaskDetail(page: Page, title: string): Promise<Locator> {
  await boardCard(page, title).first().getByRole("link", { name: title, exact: true }).click();
  const detail = taskDetail(page, title);
  await expect(detail).toBeVisible();
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
  return detail;
}

export async function backToBoard(page: Page, title: string): Promise<void> {
  await backLink(page).click();
  await expect(taskDetail(page, title)).toBeHidden();
  await expect(page.getByRole("main").getByRole("list", { name: /^Tasks( of this project)?$/ }).first()).toBeVisible();
}

export async function moveTaskViaDetail(page: Page, title: string, status: string): Promise<void> {
  const detail = await openTaskDetail(page, title);
  await setStatusInDetail(detail, status);
  await backToBoard(page, title);
}
