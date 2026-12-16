import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";

export const OPEN_LANES = ["To do", "In progress", "In review"] as const;

export function tasksBoard(page: Page): Locator {
  return page.getByRole("main").getByRole("list", { name: "Tasks", exact: true });
}

export function taskFilters(page: Page): Locator {
  return page.getByRole("main").getByRole("search", { name: "Filter tasks" });
}

export function taskSearch(page: Page): Locator {
  return taskFilters(page).getByRole("searchbox", { name: "Search" });
}

export function taskDue(page: Page): Locator {
  return taskFilters(page).getByRole("combobox", { name: "Due" });
}

export function assignedToMe(page: Page): Locator {
  return taskFilters(page).getByRole("link", { name: "Assigned to me" });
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

export async function expectBoardLoaded(page: Page): Promise<void> {
  const headings = tasksBoard(page).getByRole("heading", { level: 3 });
  await expect(headings.first()).toBeVisible();
  for (const heading of await headings.all()) await expect(heading).toHaveText(/\d+\+?$/);
}

export async function searchTasks(page: Page, text: string): Promise<void> {
  await taskSearch(page).fill(text);
  await expect.poll(() => [text, JSON.stringify(text)].includes(new URL(page.url()).searchParams.get("q") ?? "")).toBe(true);
  await expectBoardLoaded(page);
}

export async function chooseDue(page: Page, option: string): Promise<void> {
  await taskDue(page).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(taskDue(page)).toHaveText(new RegExp(option));
  await expectBoardLoaded(page);
}

export async function showAssignedToMe(page: Page): Promise<void> {
  const toggle = assignedToMe(page);
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/[?&]pic=/);
  await expectBoardLoaded(page);
}

export async function showRejected(page: Page): Promise<void> {
  const toggle = page.getByRole("main").getByRole("link", { name: "Rejected", exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(lane(page, "Rejected")).toBeVisible();
  await expectBoardLoaded(page);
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

export async function openTaskPage(page: Page, title: string): Promise<void> {
  await boardCard(page, title).first().getByRole("link", { name: title, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: title });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("link", { name: "Open full page" }).click();
  await expect(page.getByRole("main").getByRole("heading", { level: 1, name: title })).toBeVisible();
}
