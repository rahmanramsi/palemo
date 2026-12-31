import type { Locator, Page } from "@playwright/test";
import { expect, type Journey } from "./journey";
import { closeNav, mainNav, shellRoot } from "./shell";

export function waitingReviews(page: Page): Locator {
  const main = page.getByRole("main");
  return main.getByRole("table", { name: "Waiting reviews" }).or(main.getByRole("list", { name: "Waiting reviews" }));
}

export function decidedReviews(page: Page): Locator {
  const main = page.getByRole("main");
  return main.getByRole("table", { name: "Decided reviews" }).or(main.getByRole("list", { name: "Decided reviews" }));
}

export function queueRows(page: Page): Locator {
  const main = page.getByRole("main");
  return main
    .getByRole("table", { name: "Waiting reviews" })
    .getByRole("rowgroup")
    .nth(1)
    .getByRole("row")
    .or(main.getByRole("list", { name: "Waiting reviews" }).getByRole("listitem"));
}

export function decidedRows(page: Page): Locator {
  const main = page.getByRole("main");
  return main
    .getByRole("table", { name: "Decided reviews" })
    .getByRole("rowgroup")
    .nth(1)
    .getByRole("row")
    .or(main.getByRole("list", { name: "Decided reviews" }).getByRole("listitem"));
}

export function queueLink(page: Page, title: string): Locator {
  return waitingReviews(page).getByRole("link", { name: title, exact: true });
}

export async function expectQueueLoaded(page: Page): Promise<void> {
  await expect(queueRows(page).first().or(page.getByRole("main").getByText(/^Nothing to review$/)).first()).toBeVisible({ timeout: 20_000 });
}

export async function openReviewQueue(j: Journey): Promise<void> {
  await j.nav("Review queue");
  await expect(j.page.getByRole("main").getByRole("heading", { level: 1, name: "Review queue" })).toBeVisible();
  await expectQueueLoaded(j.page);
}

export async function showDecided(page: Page): Promise<void> {
  await page.getByRole("main").getByRole("tablist", { name: "Review queue" }).getByRole("tab", { name: "Decided", exact: true }).click();
  await expect(decidedRows(page).first()).toBeVisible({ timeout: 20_000 });
}

export async function setRowsPerPage(page: Page, rows: number): Promise<void> {
  const perPage = page.getByRole("navigation", { name: "Review pages" }).getByRole("combobox", { name: "Rows per page" });
  if (!(await perPage.isVisible()) || new RegExp(`\\b${rows}\\b`).test(await perPage.innerText())) return;
  await perPage.click();
  await page.getByRole("option", { name: String(rows), exact: true }).click();
  await expectQueueLoaded(page);
  await expect
    .poll(async () => (await perPage.count()) === 0 || new RegExp(`\\b${rows}\\b`).test(await perPage.innerText({ timeout: 1_000 }).catch(() => String(rows))), { timeout: 10_000 })
    .toBe(true);
}

async function pageThroughQueueUntil(page: Page, target: Locator): Promise<void> {
  await expectQueueLoaded(page);
  const next = page.getByRole("navigation", { name: "Review pages" }).getByRole("button", { name: "Next" });
  for (let i = 0; i < 20; i++) {
    if (await target.isVisible()) return;
    if (!(await next.isVisible()) || (await next.isDisabled())) return;
    const first = await queueRows(page).first().innerText();
    await next.click();
    await expect.poll(() => queueRows(page).first().innerText()).not.toBe(first);
  }
}

export async function findInQueue(page: Page, title: string): Promise<Locator> {
  const link = queueLink(page, title);
  await pageThroughQueueUntil(page, link);
  await expect(link).toBeVisible();
  return link;
}

export async function expectNotInQueue(page: Page, title: string): Promise<void> {
  const link = queueLink(page, title);
  await pageThroughQueueUntil(page, link);
  await expect(link).toHaveCount(0);
}

export function decisionSection(page: Page): Locator {
  return page.getByRole("main").getByRole("region", { name: "Decision", exact: true });
}

export function submittedBy(scope: Locator, name: string): Locator {
  return scope.getByText(new RegExp(`^${name}\\b`)).first();
}

export function reviewEntry(page: Page, text: string): Locator {
  return page.getByRole("main").getByRole("region", { name: "Conversation" }).getByRole("listitem").filter({ hasText: text });
}

export function decisionToast(page: Page, text: string): Locator {
  return page.getByRole("region", { name: "Notifications" }).getByRole("dialog", { name: text });
}

export function decisionAnnouncement(page: Page, text: string): Locator {
  return page.getByRole("status").filter({ hasText: text }).or(decisionToast(page, text)).first();
}

export async function reviewBadge(j: Journey): Promise<number> {
  const root = await shellRoot(j);
  const link = mainNav(root).getByRole("link", { name: /Review queue/ }).first();
  const name = (await link.getAttribute("aria-label")) ?? (await link.ariaSnapshot());
  await closeNav(j.page);
  return Number(/(\d+) waiting\b/.exec(name)?.[1] ?? 0);
}
