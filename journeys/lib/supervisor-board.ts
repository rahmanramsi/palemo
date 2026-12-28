import type { Locator, Page } from "@playwright/test";
import { expect } from "./journey";
import { taskDetail } from "./tasks";

export const PROJECT_BOARD = "Tasks of this project";

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function projectBoard(page: Page): Locator {
  return page.getByRole("main").getByRole("list", { name: PROJECT_BOARD });
}

export function projectLaneHeading(page: Page, name: string): Locator {
  return projectBoard(page).getByRole("heading", { level: 3, name: new RegExp(`^${escapeRe(name)}( \\d+\\+?)?$`) });
}

export function projectLane(page: Page, name: string): Locator {
  return projectBoard(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: new RegExp(`^${escapeRe(name)}( \\d+\\+?)?$`) }) });
}

export function projectCard(page: Page, lane: string, title: string): Locator {
  return projectLane(page, lane).getByRole("article").filter({ has: page.getByRole("link", { name: title, exact: true }) });
}

export async function dragCardToLane(page: Page, title: string, lane: string): Promise<void> {
  const card = projectBoard(page).getByRole("article").filter({ has: page.getByRole("link", { name: title, exact: true }) });
  await expect(card).toHaveCount(1);
  const target = projectLane(page, lane);
  await card.scrollIntoViewIfNeeded();
  const from = await card.boundingBox();
  if (!from) throw new Error(`card ${title} has no box`);
  await page.mouse.move(from.x + from.width / 2, from.y + 12);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + 20, { steps: 4 });
  await target.evaluate((el) => el.scrollIntoView({ block: "nearest", inline: "center" }));
  const to = await target.boundingBox();
  if (!to) throw new Error(`lane ${lane} has no box`);
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 8 });
  await page.mouse.up();
}

export async function openProjectTaskDetail(page: Page, title: string): Promise<Locator> {
  await projectBoard(page).getByRole("article").getByRole("link", { name: title, exact: true }).first().click();
  const detail = taskDetail(page, title);
  await expect(detail).toBeVisible();
  return detail;
}
